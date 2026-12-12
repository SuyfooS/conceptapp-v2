import "server-only";
import type { ScheduleOpenings } from "@domain/list-openings";
import { listPhotoSrc } from "@domain/list-photos";
import {
  holdsList,
  type ItemResult,
  isOutOfRange,
  LIST_ITEM_KINDS,
  LIST_ORIGINS,
  LIST_STATUSES,
  type ListDetail,
  type ListHolder,
  type ListItem,
  type ListItemKind,
  type ListPass,
  type ListProgress,
  type ListReceipt,
  type ListSchedule,
  type ListShift,
  type ListSummary,
  type ListTemplate,
  type ListTemplateInput,
  listProgress,
  listProgressSchema,
  NO_RECEIPT,
  type PassInput,
  passInput,
  type Reading,
  type ReceiveInput,
  receiveInput,
  type SavedTemplate,
  SCHEDULE_ANCHORS,
  type ScheduleRecipient,
  type SendInput,
  sendInput,
  type TemplateItem,
  type TemplateRecipient,
  templateForSave,
} from "@domain/lists";
import { type Role, STAFF_ROLES, type StaffRole } from "@domain/modules";
import { BASE_ROLES, type NamedRole } from "@domain/role-access";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database, Json } from "./database.types";
import {
  type DatabaseRefusal,
  type ItemFailure,
  itemFailureOf,
  type ListFailure,
  listFailureOf,
  type ReceiptFailure,
  receiptFailureOf,
} from "./list-failures";
import {
  CHANGE_COLUMNS,
  CHANGE_COLUMNS_BEFORE_FIX,
  changesOf,
  REOPEN_COLUMNS,
  reopensOf,
} from "./list-history";
import { isMissingColumn, isMissingFunction } from "./missing";
import { isMissingTable } from "./notifications";
import { readAllPages, readAllPagesIn } from "./pages";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

/*
 * Lists (supabase/migrations/20261109000600_lists.sql). Reads run under RLS as
 * the signed-in person: a list is read by whoever holds it, sent it, was given
 * it or asked for it, and by list managers, so "my lists" filters to what the
 * person holds. Writes run with the secret key for `actorId`; the database
 * checks who may do what, and callers check the actor is the signed-in person
 * and not viewing as someone else. Everything tolerates a project the
 * migration hasn't reached yet ("notYet").
 */

/** Why a write was refused, for the screens' words (@db/list-failures). */
export type {
  ItemFailure,
  ListFailure,
  ReceiptFailure,
} from "./list-failures";

/** A write's answer; `F` is why it can be refused (an item's, with a fix's). */
export type ListWrite<T, F extends string = ListFailure> =
  | { ok: true; value: T }
  | {
      ok: false;
      failure: F;
      /**
       * A template the database did save before what came after failed: its
       * id, so an editor that was making it takes it and never makes it
       * twice (`saveListTemplate`).
       */
      saved?: string;
    };

const failureOf = (error: DatabaseRefusal) => listFailureOf(error);

const refused = <F extends string>(failure: F) =>
  ({ ok: false, failure }) as const;

/** `at_time` for a write, when the caller says when it happened. */
const atTime = (at?: Date) => (at ? { at_time: at.toISOString() } : {});

/** A text column the database keeps to a list of words, read leniently. */
function oneOf<T extends string>(
  words: readonly T[],
  value: string | null,
  fallback: T,
): T {
  return words.find((word) => word === value) ?? fallback;
}

// A list goes to a staff role only (private.list_recipient refuses others).
const roleOf = (value: string | null): StaffRole =>
  oneOf(STAFF_ROLES, value, "worker");

type ListRow = Pick<
  Database["public"]["Tables"]["lists"]["Row"],
  | "id"
  | "name"
  | "status"
  | "origin"
  | "recipient_kind"
  | "recipient_department"
  | "recipient_role"
  | "from_department"
  | "template_id"
  | "sent_by"
  | "opens_at"
  | "due_at"
  | "finished_at"
  | "finished_by"
  | "closed_at"
  | "closed_by"
>;

const LIST_COLUMNS =
  "id, name, status, origin, recipient_kind, recipient_department, recipient_role, from_department, template_id, sent_by, opens_at, due_at, finished_at, finished_by, closed_at, closed_by";

/** A role recipient, with the role the business named on it when there is one. */
const roleHolder = (role: string | null, named: string | undefined) =>
  named === undefined
    ? { kind: "role" as const, role: roleOf(role) }
    : { kind: "role" as const, role: roleOf(role), namedRole: named };

/**
 * The role the business named that each row goes to
 * (`recipient_named_role`, the roles plan's R11d), by the row's id, read
 * with `query`: only the rows that name one. Read beside the rest, so a
 * project without 20261115001900_named_roles_lists.sql reads none (none
 * names one there) and every screen reads as before.
 */
async function namedRolesOf(
  query: PromiseLike<{
    data: { id: string; recipient_named_role: string | null }[] | null;
    error: { code?: string; message: string } | null;
  }>,
): Promise<Map<string, string>> {
  const { data, error } = await query;
  if (isMissingColumn(error)) return new Map();
  if (error) throw error;
  return new Map(
    (data ?? []).flatMap((row): [string, string][] =>
      row.recipient_named_role ? [[row.id, row.recipient_named_role]] : [],
    ),
  );
}

/**
 * When each list was last fixed after it closed (`lists.fixed_at`, L6b-1),
 * by the row's id, read with `query`: only the rows fixed. Read beside the
 * rest, so a project without 20261116000300_lists_fix.sql reads none (none
 * was fixed there) and every screen reads as before.
 */
async function fixedTimesOf(
  query: PromiseLike<{
    data: { id: string; fixed_at: string | null }[] | null;
    error: { code?: string; message: string } | null;
  }>,
): Promise<Map<string, string>> {
  const { data, error } = await query;
  if (isMissingColumn(error)) return new Map();
  if (error) throw error;
  return new Map(
    (data ?? []).flatMap((row): [string, string][] =>
      row.fixed_at ? [[row.id, row.fixed_at]] : [],
    ),
  );
}

/**
 * "התקבל" of one list (D2a): whether it asks the department that asked to
 * confirm what came, who last did and when, and each item's count, in one
 * read beside the rest. A project without 20261209000600_lists_receipt.sql
 * reads a list that doesn't ask, and every screen reads as before.
 */
async function receiptOf(
  supabase: Supabase,
  listId: string,
): Promise<{ receipt: ListReceipt; received: Map<string, number> }> {
  const { data, error } = await supabase
    .from("lists")
    // bounded: one list's items, at most 60.
    .select(
      "confirms_receipt, received_at, received_by, list_items(id, received)",
    )
    .eq("id", listId)
    .not("list_items.received", "is", null)
    .maybeSingle();
  if (isMissingColumn(error)) {
    return { receipt: NO_RECEIPT, received: new Map() };
  }
  if (error) throw error;
  if (!data) return { receipt: NO_RECEIPT, received: new Map() };
  return {
    receipt: {
      asks: data.confirms_receipt,
      receivedAt: data.received_at,
      receivedBy: data.received_by,
    },
    received: new Map(
      (data.list_items ?? []).flatMap((row): [string, number][] =>
        row.received === null ? [] : [[row.id, row.received]],
      ),
    ),
  };
}

/**
 * The templates of these ids whose orders confirm what came (D2a), read
 * beside the rest: none before 20261209000600_lists_receipt.sql.
 */
async function confirmingTemplates(
  supabase: SupabaseClient<Database>,
  ids: readonly string[],
): Promise<Set<string>> {
  const { data, error } = await readAllPagesIn(ids, (part, first, last) =>
    supabase
      .from("list_templates")
      .select("id")
      .in("id", part)
      .eq("confirm_receipt", true)
      .order("id")
      .range(first, last),
  );
  if (isMissingColumn(error)) return new Set();
  if (error) throw error;
  return new Set((data ?? []).map((row) => row.id));
}

function holderOf(
  row: ListRow,
  people: readonly string[],
  named?: string,
): ListHolder {
  switch (row.recipient_kind) {
    case "department":
      return { kind: "department", department: row.recipient_department ?? "" };
    case "role":
      return roleHolder(row.recipient_role, named);
    case "shift":
      return { kind: "shift", people: [...people] };
    default:
      return { kind: "person", people: [...people] };
  }
}

function summaryOf(
  row: ListRow,
  people: readonly string[],
  progress: ListProgress,
  named?: string,
  fixedAt?: string,
): ListSummary {
  return {
    id: row.id,
    name: row.name,
    status: oneOf(LIST_STATUSES, row.status, "open"),
    origin: oneOf(LIST_ORIGINS, row.origin, "sent"),
    holder: holderOf(row, people, named),
    fromDepartment: row.from_department,
    templateId: row.template_id,
    sentBy: row.sent_by,
    opensAt: row.opens_at,
    dueAt: row.due_at,
    finishedAt: row.finished_at,
    finishedBy: row.finished_by,
    closedAt: row.closed_at,
    closedBy: row.closed_by,
    fixedAt: fixedAt ?? null,
    progress,
  };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * The people, the progress, the named roles (`namedRolesOf`) and the last
 * fixes (`fixedTimesOf`) of these lists, read under RLS. Each read takes the
 * ids in parts, so the address stays short, and each part page by page
 * (`readAllPagesIn`): a day's lists, with the closed ones still to fix
 * (L6b-2), and their people, can pass PostgREST's `max_rows`, past which a
 * read is cut short without an error and the counts would come out wrong.
 */
async function partsOf(
  supabase: Supabase,
  ids: readonly string[],
): Promise<
  | {
      people: Map<string, string[]>;
      progress: Map<string, ListProgress>;
      named: Map<string, string>;
      fixed: Map<string, string>;
    }
  | "notYet"
> {
  const people = new Map<string, string[]>();
  const items = new Map<string, { required: boolean; done: boolean }[]>();
  let named = new Map<string, string>();
  let fixed = new Map<string, string>();
  if (ids.length > 0) {
    const [peopleRows, itemRows, namedRows, fixedRows] = await Promise.all([
      readAllPagesIn(ids, (part, first, last) =>
        supabase
          .from("list_people")
          .select("list_id, user_id")
          .in("list_id", part)
          .order("list_id")
          .order("user_id")
          .range(first, last),
      ),
      readAllPagesIn(ids, (part, first, last) =>
        supabase
          .from("list_items")
          .select("list_id, required, done")
          .in("list_id", part)
          .order("list_id")
          .order("id")
          .range(first, last),
      ),
      namedRolesOf(
        readAllPagesIn(ids, (part, first, last) =>
          supabase
            .from("lists")
            .select("id, recipient_named_role")
            .in("id", part)
            .not("recipient_named_role", "is", null)
            .order("id")
            .range(first, last),
        ),
      ),
      fixedTimesOf(
        readAllPagesIn(ids, (part, first, last) =>
          supabase
            .from("lists")
            .select("id, fixed_at")
            .in("id", part)
            .not("fixed_at", "is", null)
            .order("id")
            .range(first, last),
        ),
      ),
    ]);
    named = namedRows;
    fixed = fixedRows;
    for (const { error } of [peopleRows, itemRows]) {
      if (error) {
        if (isMissingTable(error)) return "notYet";
        throw error;
      }
    }
    for (const row of peopleRows.data ?? []) {
      people.set(row.list_id, [
        ...(people.get(row.list_id) ?? []),
        row.user_id,
      ]);
    }
    for (const row of itemRows.data ?? []) {
      items.set(row.list_id, [...(items.get(row.list_id) ?? []), row]);
    }
  }
  const progress = new Map(
    ids.map((id) => [id, listProgress(items.get(id) ?? [])]),
  );
  return { people, progress, named, fixed };
}

async function summaries(
  supabase: Supabase,
  rows: readonly ListRow[],
): Promise<ListSummary[] | "notYet"> {
  const parts = await partsOf(
    supabase,
    rows.map((row) => row.id),
  );
  if (parts === "notYet") return parts;
  return rows.map((row) =>
    summaryOf(
      row,
      parts.people.get(row.id) ?? [],
      parts.progress.get(row.id) ?? listProgress([]),
      parts.named.get(row.id),
      parts.fixed.get(row.id),
    ),
  );
}

/** A window of time, as ISO instants: from, and up to but not including, to. */
export type Window = { from: string; to: string };

/**
 * Every open list the person may read, and those closed that opened in the
 * window, each page by page (`id` breaking ties, so none falls between two).
 */
async function openAndClosed(
  supabase: Supabase,
  businessId: string,
  window: Window,
) {
  return Promise.all([
    readAllPages((first, last) =>
      supabase
        .from("lists")
        .select(LIST_COLUMNS)
        .eq("business_id", businessId)
        .eq("status", "open")
        .order("due_at", { ascending: true, nullsFirst: false })
        .order("opens_at", { ascending: true })
        .order("id", { ascending: true })
        .range(first, last),
    ),
    readAllPages((first, last) =>
      supabase
        .from("lists")
        .select(LIST_COLUMNS)
        .eq("business_id", businessId)
        .neq("status", "open")
        .gte("opens_at", window.from)
        .lt("opens_at", window.to)
        .order("opens_at", { ascending: false })
        .order("id", { ascending: false })
        .range(first, last),
    ),
  ]);
}

/**
 * The lists a person holds now (their people, their departments, their role,
 * or the role the business named that they hold, `namedRole`): every open
 * one, and those that opened in the window and are closed. Not every list
 * they may read: a list manager reads them all. `asked` is the open orders
 * one of their departments asked for that another holds (L5), which they
 * follow from Lists. With `fixableSince` (L6b-2: someone given "תיקון
 * רשימות שנסגרו", the start of the business's own window for it, now less
 * its `fixHours`), also `fixable`: the finished lists they hold that opened
 * before `window` and were finished since `fixableSince`, the latest close
 * first; the caller still holds each one to its window to the moment
 * (`fixDeadline`). `departments`: the person's departments, archived ones
 * too, when the caller already reads them (the business's departments come
 * with their people), so they are not read again (fix F6); a promise, so the
 * lists are asked for beside it rather than after it.
 */
export async function getMyLists(
  businessId: string,
  person: { userId: string; role: Role; namedRole?: string | null },
  window: Window,
  fixableSince: string | null = null,
  departments?: PromiseLike<readonly string[]>,
): Promise<
  | { held: ListSummary[]; asked: ListSummary[]; fixable: ListSummary[] }
  | "notYet"
> {
  const supabase = await createClient();
  const [[open, closed], own, earlier] = await Promise.all([
    openAndClosed(supabase, businessId, window),
    departments ?? ownDepartments(supabase, businessId, person.userId),
    fixableSince === null
      ? null
      : readAllPages((first, last) =>
          supabase
            .from("lists")
            .select(LIST_COLUMNS)
            .eq("business_id", businessId)
            .eq("status", "finished")
            .gte("finished_at", fixableSince)
            .lt("opens_at", window.from)
            .order("finished_at", { ascending: false })
            .order("id", { ascending: false })
            .range(first, last),
        ),
  ]);
  for (const { error } of [open, closed, ...(earlier ? [earlier] : [])]) {
    if (error) {
      if (isMissingTable(error)) return "notYet";
      throw error;
    }
  }
  if (own === "notYet") return own;
  const before = earlier?.data ?? [];
  const all = await summaries(supabase, [
    ...(open.data ?? []),
    ...(closed.data ?? []),
    ...before,
  ]);
  if (all === "notYet") return all;
  const mine = { ...person, departments: [...own] };
  const earlierIds = new Set(before.map((row) => row.id));
  const theirs = all.filter((list) => holdsList(list.holder, mine));
  const held = theirs.filter((list) => !earlierIds.has(list.id));
  const fixable = theirs.filter((list) => earlierIds.has(list.id));
  const asked = all.filter(
    (list) =>
      list.status === "open" &&
      list.fromDepartment !== null &&
      mine.departments.includes(list.fromDepartment) &&
      !holdsList(list.holder, mine),
  );
  return { held, asked, fixable };
}

/** The departments a person is in, archived ones too, as `getMyLists` reads them. */
async function ownDepartments(
  supabase: SupabaseClient<Database>,
  businessId: string,
  userId: string,
): Promise<string[] | "notYet"> {
  const { data, error } = await supabase
    // bounded: one person's departments, of at most 30 live ones.
    .from("department_members")
    .select("department_id")
    .eq("business_id", businessId)
    .eq("user_id", userId);
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return (data ?? []).map((row) => row.department_id);
}

/**
 * Every open list of the business and those closed that opened in the window,
 * whoever holds them: what list managers and a view session read on Lists and
 * Today. Under RLS, so anyone else gets only what they may read.
 */
export async function getBusinessLists(
  businessId: string,
  window: Window,
): Promise<ListSummary[] | "notYet"> {
  const supabase = await createClient();
  const [open, closed] = await openAndClosed(supabase, businessId, window);
  for (const { error } of [open, closed]) {
    if (error) {
      if (isMissingTable(error)) return "notYet";
      throw error;
    }
  }
  return summaries(supabase, [...(open.data ?? []), ...(closed.data ?? [])]);
}

/**
 * The lists of a business that opened in the window, whatever became of them:
 * the manager's overview and its history. Under RLS, so only for those who
 * read every list (list managers, and the team viewing as a manager).
 */
export async function getListsOn(
  businessId: string,
  window: Window,
): Promise<ListSummary[] | "notYet"> {
  const supabase = await createClient();
  // A window of a month or more holds many days' lists: page by page.
  const { data, error } = await readAllPages((first, last) =>
    supabase
      .from("lists")
      .select(LIST_COLUMNS)
      .eq("business_id", businessId)
      .gte("opens_at", window.from)
      .lt("opens_at", window.to)
      .order("opens_at", { ascending: true })
      .order("id", { ascending: true })
      .range(first, last),
  );
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return summaries(supabase, data ?? []);
}

const shiftSchema = z.object({
  day: z.string(),
  name: z.string(),
  start: z.string(),
  end: z.string(),
});

const ITEM_COLUMNS =
  "id, template_item_id, kind, label, hint, required, unit, min_value, max_value, requested, given, checked, reading, answer, photo_path, comment, done, done_by, done_at";

/**
 * A list's items in order, under RLS. When the fixes' migration
 * (20261116000300_lists_fix.sql) isn't on the project yet, read without when
 * each was last fixed: none was; when the photos' migration
 * (20261110001500_list_photos.sql) isn't either, without when a photo was
 * removed: none was.
 */
async function itemRows(supabase: Supabase, listId: string) {
  const withFixed = await supabase
    // bounded: one list's items, at most 60 (and in the two reads below).
    .from("list_items")
    .select(`${ITEM_COLUMNS}, photo_removed_at, fixed_at`)
    .eq("list_id", listId)
    .order("position");
  if (!isMissingColumn(withFixed.error)) return withFixed;
  const withRemoved = await supabase
    // bounded: one list's items.
    .from("list_items")
    .select(`${ITEM_COLUMNS}, photo_removed_at`)
    .eq("list_id", listId)
    .order("position");
  if (!isMissingColumn(withRemoved.error)) {
    return {
      ...withRemoved,
      data: (withRemoved.data ?? []).map((row) => ({ ...row, fixed_at: null })),
    };
  }
  const without = await supabase
    // bounded: one list's items.
    .from("list_items")
    .select(ITEM_COLUMNS)
    .eq("list_id", listId)
    .order("position");
  return {
    ...without,
    data: (without.data ?? []).map((row) => ({
      ...row,
      photo_removed_at: null,
      fixed_at: null,
    })),
  };
}

/**
 * Rows of a table of each item's history: none where its migration hasn't
 * reached the project yet.
 */
function historyRows<T>(read: {
  data: T[] | null;
  error: { code?: string; message: string } | null;
}): T[] {
  if (read.error) {
    if (isMissingTable(read.error)) return [];
    throw read.error;
  }
  return read.data ?? [];
}

/**
 * At most this many of a list's changes, and of its reopens, are read: the
 * newest. The API answers at most 1000 rows (`max_rows` in
 * supabase/config.toml, as on the hosted project) and would cut the newest
 * ones silently, so the read asks for fewer, newest first, and a list
 * changed more often than this (a tick taken back and given again all day)
 * loses only its oldest changes. An item whose first change read isn't its
 * first is said from there, as written then.
 */
const HISTORY_ROWS = 900;

/**
 * A list's item changes, newest first, the newest `HISTORY_ROWS`, under RLS:
 * with whether each was a fix after the close (L6b-1), or, where
 * 20261116000300_lists_fix.sql hasn't reached the project yet, without (none
 * was).
 */
async function changeRows(
  supabase: Supabase,
  listId: string,
): Promise<{
  data: unknown[] | null;
  error: { code?: string; message: string } | null;
}> {
  const withFixed = await supabase
    .from("list_item_changes")
    .select(CHANGE_COLUMNS)
    .eq("list_id", listId)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(HISTORY_ROWS);
  if (!isMissingColumn(withFixed.error)) return withFixed;
  return await supabase
    .from("list_item_changes")
    .select(CHANGE_COLUMNS_BEFORE_FIX)
    .eq("list_id", listId)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(HISTORY_ROWS);
}

/**
 * What happened to a list's items, oldest first (those of one moment, the
 * demo seed's, as they were made), and the closes its reopens undid (L6a),
 * under RLS: the newest `HISTORY_ROWS` of each. None where
 * 20261116000200_list_history.sql hasn't reached the project yet: the list
 * still opens, with no history.
 */
async function historyOf(
  supabase: Supabase,
  listId: string,
): Promise<Pick<ListDetail, "changes" | "reopens">> {
  const [changes, reopens] = await Promise.all([
    changeRows(supabase, listId),
    supabase
      .from("list_reopens")
      .select(REOPEN_COLUMNS)
      .eq("list_id", listId)
      .order("reopened_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(HISTORY_ROWS),
  ]);
  return {
    changes: changesOf(historyRows(changes).reverse()),
    reopens: reopensOf(historyRows(reopens).reverse()),
  };
}

/**
 * One list with its items, passes and history (L6a: what happened to each
 * item, and the closes its reopens undid), and when it and each item were
 * last fixed after the close (L6b-1), if the person may read it.
 */
export async function getList(
  listId: string,
): Promise<ListDetail | null | "notYet"> {
  const supabase = await createClient();
  const [list, items, people, passes, named, fixed, history, receipt] =
    await Promise.all([
      supabase
        .from("lists")
        .select(`${LIST_COLUMNS}, note, asks_quantities, shift`)
        .eq("id", listId)
        .maybeSingle(),
      itemRows(supabase, listId),
      // One list can go to everyone on the staff.
      readAllPages((first, last) =>
        supabase
          .from("list_people")
          .select("user_id")
          .eq("list_id", listId)
          .order("user_id")
          .range(first, last),
      ),
      supabase
        // bounded: one list's passes between departments.
        .from("list_passes")
        .select(
          "id, from_department, to_department, passed_by, passed_at, note",
        )
        .eq("list_id", listId)
        .order("passed_at"),
      namedRolesOf(
        supabase
          // bounded: one list.
          .from("lists")
          .select("id, recipient_named_role")
          .eq("id", listId)
          .not("recipient_named_role", "is", null),
      ),
      fixedTimesOf(
        supabase
          // bounded: one list.
          .from("lists")
          .select("id, fixed_at")
          .eq("id", listId)
          .not("fixed_at", "is", null),
      ),
      historyOf(supabase, listId),
      receiptOf(supabase, listId),
    ]);
  for (const { error } of [list, items, people, passes]) {
    if (error) {
      if (isMissingTable(error)) return "notYet";
      throw error;
    }
  }
  if (!list.data) return null;
  const itemList: ListItem[] = (items.data ?? []).map((row) => ({
    id: row.id,
    templateItemId: row.template_item_id,
    kind: oneOf<ListItemKind>(LIST_ITEM_KINDS, row.kind, "check"),
    label: row.label,
    hint: row.hint,
    required: row.required,
    unit: row.unit,
    min: row.min_value,
    max: row.max_value,
    requested: row.requested,
    given: row.given,
    checked: row.checked === true,
    reading: row.reading,
    answer: row.answer,
    // A photo still kept is shown through the app's route; one the clean-up
    // removed is said in words.
    photo: row.photo_removed_at === null ? listPhotoSrc(row.photo_path) : null,
    photoRemoved: row.photo_path !== null && row.photo_removed_at !== null,
    comment: row.comment,
    done: row.done,
    doneBy: row.done_by,
    doneAt: row.done_at,
    fixedAt: row.fixed_at,
    received: receipt.received.get(row.id) ?? null,
  }));
  const passList: ListPass[] = (passes.data ?? []).map((row) => ({
    id: row.id,
    fromDepartment: row.from_department,
    toDepartment: row.to_department,
    passedBy: row.passed_by,
    passedAt: row.passed_at,
    note: row.note,
  }));
  const shift = shiftSchema.safeParse(list.data.shift);
  return {
    ...summaryOf(
      list.data,
      (people.data ?? []).map((row) => row.user_id),
      listProgress(itemList),
      named.get(list.data.id),
      fixed.get(list.data.id),
    ),
    note: list.data.note,
    asksQuantities: list.data.asks_quantities,
    shift: shift.success ? (shift.data satisfies ListShift) : null,
    items: itemList,
    passes: passList,
    ...history,
    receipt: receipt.receipt,
  };
}

const TEMPLATE_COLUMNS =
  "id, key, name, note, recipient_kind, recipient_department, recipient_shift, recipient_role, from_department, asks_quantities, version, archived_at";

type TemplateRow = Pick<
  Database["public"]["Tables"]["list_templates"]["Row"],
  | "id"
  | "key"
  | "name"
  | "note"
  | "recipient_kind"
  | "recipient_department"
  | "recipient_shift"
  | "recipient_role"
  | "from_department"
  | "asks_quantities"
  | "version"
  | "archived_at"
>;

function templateRecipientOf(
  row: {
    recipient_kind: string | null;
    recipient_department: string | null;
    recipient_shift: string | null;
    recipient_role: string | null;
  },
  named?: string,
): TemplateRecipient | null {
  switch (row.recipient_kind) {
    case "department":
      return row.recipient_department
        ? { kind: "department", department: row.recipient_department }
        : null;
    case "shift":
      return row.recipient_shift
        ? { kind: "shift", shift: row.recipient_shift }
        : null;
    case "role":
      return roleHolder(row.recipient_role, named);
    default:
      return null;
  }
}

/**
 * Templates with their items and (for list managers, and the team through
 * the secret key) their schedules. A hundred templates of 60 items pass
 * PostgREST's 1000 rows, so each read takes the ids in parts and each part
 * page by page, a template's items and times in their order.
 */
async function templatesFrom(
  supabase: SupabaseClient<Database>,
  rows: readonly TemplateRow[],
  /**
   * Reads "התקבל" too (D2a): only where the editor opens one, the one
   * screen that shows it; elsewhere every template reads as not asking.
   */
  { receipt = false }: { receipt?: boolean } = {},
): Promise<ListTemplate[] | "notYet"> {
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return [];
  const [items, schedules, namedTemplates, namedSchedules, confirming] =
    await Promise.all([
      readAllPagesIn(ids, (part, first, last) =>
        supabase
          .from("list_template_items")
          .select(
            "id, template_id, kind, label, hint, required, unit, min_value, max_value, default_quantity",
          )
          .in("template_id", part)
          .order("template_id")
          .order("position")
          .order("id")
          .range(first, last),
      ),
      readAllPagesIn(ids, (part, first, last) =>
        supabase
          .from("list_schedules")
          .select(
            "id, template_id, days, anchor, shift_key, opens_offset, due_offset, recipient_kind, recipient_user, recipient_department, recipient_shift, recipient_role, active, starts_on, opens_from",
          )
          .in("template_id", part)
          .order("template_id")
          .order("position")
          .order("id")
          .range(first, last),
      ),
      namedRolesOf(
        readAllPagesIn(ids, (part, first, last) =>
          supabase
            .from("list_templates")
            .select("id, recipient_named_role")
            .in("id", part)
            .not("recipient_named_role", "is", null)
            .order("id")
            .range(first, last),
        ),
      ),
      namedRolesOf(
        readAllPagesIn(ids, (part, first, last) =>
          supabase
            .from("list_schedules")
            .select("id, recipient_named_role")
            .in("template_id", part)
            .not("recipient_named_role", "is", null)
            .order("id")
            .range(first, last),
        ),
      ),
      receipt
        ? confirmingTemplates(supabase, ids)
        : Promise.resolve(new Set<string>()),
    ]);
  for (const { error } of [items, schedules]) {
    if (error) {
      if (isMissingTable(error)) return "notYet";
      throw error;
    }
  }
  const itemsOf = new Map<string, TemplateItem[]>();
  for (const row of items.data ?? []) {
    itemsOf.set(row.template_id, [
      ...(itemsOf.get(row.template_id) ?? []),
      {
        id: row.id,
        kind: oneOf<ListItemKind>(LIST_ITEM_KINDS, row.kind, "check"),
        label: row.label,
        hint: row.hint,
        required: row.required,
        unit: row.unit,
        min: row.min_value,
        max: row.max_value,
        defaultQuantity: row.default_quantity,
      },
    ]);
  }
  const schedulesOf = new Map<string, ListSchedule[]>();
  for (const row of schedules.data ?? []) {
    const recipient: ScheduleRecipient | null =
      row.recipient_kind === "person" && row.recipient_user
        ? { kind: "person", user: row.recipient_user }
        : templateRecipientOf(row, namedSchedules.get(row.id));
    if (!recipient) continue;
    schedulesOf.set(row.template_id, [
      ...(schedulesOf.get(row.template_id) ?? []),
      {
        id: row.id,
        days: row.days,
        anchor: oneOf(SCHEDULE_ANCHORS, row.anchor, "day"),
        shift: row.shift_key,
        opensOffset: row.opens_offset,
        dueOffset: row.due_offset,
        recipient,
        active: row.active,
        startsOn: row.starts_on,
        opensFrom: row.opens_from,
      },
    ]);
  }
  return rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    note: row.note,
    recipient: templateRecipientOf(row, namedTemplates.get(row.id)),
    fromDepartment: row.from_department,
    asksQuantities: row.asks_quantities,
    confirmReceipt: confirming.has(row.id),
    version: row.version,
    archivedAt: row.archived_at,
    items: itemsOf.get(row.id) ?? [],
    schedules: schedulesOf.get(row.id) ?? [],
  }));
}

/**
 * The business's list templates, in their order: live ones for every member,
 * the removed ones too for list managers (for the undo). Page by page: the
 * removed ones are kept.
 */
export async function getListTemplates(
  businessId: string,
): Promise<ListTemplate[] | "notYet"> {
  const supabase = await createClient();
  const { data, error } = await readAllPages((first, last) =>
    supabase
      .from("list_templates")
      .select(TEMPLATE_COLUMNS)
      .eq("business_id", businessId)
      .order("position")
      .order("name")
      .order("id")
      .range(first, last),
  );
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return templatesFrom(supabase, data ?? []);
}

/** A template as Lists and Today offer it to send: no items, no times. */
export type ListTemplateHead = Pick<
  ListTemplate,
  "id" | "name" | "fromDepartment" | "archivedAt"
>;

/**
 * The business's list templates as `getListTemplates` reads them, in the same
 * order and under the same RLS (live ones for every member, the removed ones
 * too for list managers), with only what the send button needs: the home
 * never draws their items or times, which cost four reads more (fix F6).
 */
export async function getListTemplateHeads(
  businessId: string,
): Promise<ListTemplateHead[] | "notYet"> {
  const supabase = await createClient();
  const { data, error } = await readAllPages((first, last) =>
    supabase
      .from("list_templates")
      .select("id, name, from_department, archived_at")
      .eq("business_id", businessId)
      .order("position")
      .order("name")
      .order("id")
      .range(first, last),
  );
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    fromDepartment: row.from_department,
    archivedAt: row.archived_at,
  }));
}

/**
 * One template of the business, if the person may read it. Someone in
 * several businesses reads it only in the one they are in now.
 */
export async function getListTemplate(
  businessId: string,
  templateId: string,
): Promise<ListTemplate | null | "notYet"> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("list_templates")
    .select(TEMPLATE_COLUMNS)
    .eq("business_id", businessId)
    .eq("id", templateId)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  if (!data) return null;
  const templates = await templatesFrom(supabase, [data], { receipt: true });
  return templates === "notYet" ? templates : (templates[0] ?? null);
}

/**
 * A business's list templates for the console, removed ones too, with their
 * times: the team sets a business's lists up but isn't a member, so RLS has
 * nothing to show it. Callers check that the person is on the team first.
 */
export async function getListTemplatesForTeam(
  businessId: string,
): Promise<ListTemplate[] | "notYet"> {
  const admin = createAdminClient();
  const { data, error } = await readAllPages((first, last) =>
    admin
      .from("list_templates")
      .select(TEMPLATE_COLUMNS)
      .eq("business_id", businessId)
      .order("position")
      .order("name")
      .order("id")
      .range(first, last),
  );
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return templatesFrom(admin, data ?? []);
}

/** A role the business named, as the lists' screens offer and name it. */
export type ListRole = NamedRole & { archived: boolean };

const ListRoleRow = z.object({
  id: z.uuid(),
  base: z.enum(BASE_ROLES),
  name: z.string(),
  name_en: z.string().nullable(),
  archived_at: z.string().nullable(),
});

/**
 * The roles the business named, archived ones too (a list sent before keeps
 * its name), in their order, read with `supabase`: the lists' screens offer
 * the live ones next to the built-in roles (the roles plan's R11d). None
 * until the database sends lists to them
 * (20261115001900_named_roles_lists.sql: `lists.recipient_named_role`), so
 * a screen never offers what it can't send.
 */
async function readListRoles(
  supabase: SupabaseClient<Database>,
  businessId: string,
): Promise<ListRole[]> {
  const [roles, takes] = await Promise.all([
    supabase
      .from("business_roles")
      .select("id, base, name, name_en, archived_at")
      .eq("business_id", businessId)
      .order("sort")
      .order("created_at"),
    supabase.from("lists").select("recipient_named_role").limit(0),
  ]);
  if (isMissingColumn(takes.error)) return [];
  if (takes.error) throw takes.error;
  // PostgREST's and Postgres's "no such table".
  if (roles.error?.code === "PGRST205" || roles.error?.code === "42P01") {
    return [];
  }
  if (roles.error) throw roles.error;
  return z
    .array(ListRoleRow)
    .parse(roles.data)
    .map((row) => ({
      id: row.id,
      base: row.base,
      name: row.name,
      nameEn: row.name_en,
      archived: row.archived_at !== null,
    }));
}

/**
 * The same, as the business's members read them (RLS: a colleague's role is
 * no secret), for the lists' screens in the app.
 */
export async function getListRoles(businessId: string): Promise<ListRole[]> {
  return readListRoles(await createClient(), businessId);
}

/**
 * The same, for the console's template screens, with the secret key: the
 * team isn't a member. Callers check first that the person is on the team.
 */
export async function getListRolesForTeam(
  businessId: string,
): Promise<ListRole[]> {
  return readListRoles(createAdminClient(), businessId);
}

/**
 * Where a business is, for its times in the console: its zone and the city
 * its Shabbat follows. The team isn't a member, so this reads with the
 * secret key; callers check that the person is on the team first.
 */
export async function getBusinessPlaceForTeam(
  businessId: string,
): Promise<{ timeZone: string; shabbatCity: string | null } | null> {
  const { data, error } = await createAdminClient()
    .from("businesses")
    .select("timezone, shabbat_city")
    .eq("id", businessId)
    .maybeSingle();
  if (error) throw error;
  return data
    ? { timeZone: data.timezone, shabbatCity: data.shabbat_city }
    : null;
}

/** One template of the business for the console, or null when it isn't one. */
export async function getListTemplateForTeam(
  businessId: string,
  templateId: string,
): Promise<ListTemplate | null | "notYet"> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("list_templates")
    .select(TEMPLATE_COLUMNS)
    .eq("business_id", businessId)
    .eq("id", templateId)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  if (!data) return null;
  const templates = await templatesFrom(admin, [data], { receipt: true });
  return templates === "notYet" ? templates : (templates[0] ?? null);
}

/**
 * The lists the person sent that opened in the window, newest first: "sent
 * today" on the send screen. Under RLS, which lets a sender read their own.
 */
export async function getSentLists(
  businessId: string,
  userId: string,
  window: Window,
): Promise<ListSummary[] | "notYet"> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lists")
    .select(LIST_COLUMNS)
    .eq("business_id", businessId)
    .eq("sent_by", userId)
    .gte("opens_at", window.from)
    .lt("opens_at", window.to)
    .order("opens_at", { ascending: false })
    .limit(50);
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return summaries(supabase, data ?? []);
}

/**
 * The readings of a template's number item in the window, oldest first, each
 * flagged when it was outside the item's range: the walk-in fridge across a
 * month. Page by page: a few a day over a long window pass 1000.
 */
export async function getReadings(
  templateItemId: string,
  window: Window,
): Promise<Reading[] | "notYet"> {
  const supabase = await createClient();
  const { data, error } = await readAllPages((first, last) =>
    supabase
      .from("list_items")
      .select("id, list_id, reading, min_value, max_value, done_at, done_by")
      .eq("template_item_id", templateItemId)
      .not("reading", "is", null)
      .gte("done_at", window.from)
      .lt("done_at", window.to)
      .order("done_at")
      .order("id")
      .range(first, last),
  );
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return (data ?? []).flatMap((row) =>
    row.reading === null || row.done_at === null
      ? []
      : [
          {
            listId: row.list_id,
            itemId: row.id,
            reading: row.reading,
            doneAt: row.done_at,
            doneBy: row.done_by,
            outOfRange: isOutOfRange({
              reading: row.reading,
              min: row.min_value,
              max: row.max_value,
            }),
          },
        ],
  );
}

/** A number item of a list, with its reading if it has one. */
export type ListReading = {
  listId: string;
  itemId: string;
  templateItemId: string | null;
  label: string;
  unit: string | null;
  min: number | null;
  max: number | null;
  reading: number | null;
  doneAt: string | null;
  doneBy: string | null;
  /** When it was last fixed after its list closed (L6b-1), or null. */
  fixedAt: string | null;
  outOfRange: boolean;
};

const READING_COLUMNS =
  "id, list_id, template_item_id, label, unit, min_value, max_value, reading, done_at, done_by";

/**
 * The number items of these lists, list by list and in each list's order,
 * with their readings: the manager's overview of a day and its week. Under
 * RLS, which lets the reader see the items of the lists they read. A week's
 * lists are many ids, so in parts, and each part page by page. Where
 * 20261116000300_lists_fix.sql hasn't reached the project yet, none was
 * fixed.
 */
export async function getListReadings(
  listIds: readonly string[],
): Promise<ListReading[] | "notYet"> {
  if (listIds.length === 0) return [];
  const supabase = await createClient();
  const withFixed = await readAllPagesIn(listIds, (part, first, last) =>
    supabase
      .from("list_items")
      .select(`${READING_COLUMNS}, fixed_at`)
      .in("list_id", part)
      .eq("kind", "number")
      .order("list_id")
      .order("position")
      .order("id")
      .range(first, last),
  );
  const { data, error } = !isMissingColumn(withFixed.error)
    ? withFixed
    : await readAllPagesIn(listIds, (part, first, last) =>
        supabase
          .from("list_items")
          .select(READING_COLUMNS)
          .in("list_id", part)
          .eq("kind", "number")
          .order("list_id")
          .order("position")
          .order("id")
          .range(first, last),
      ).then((read) =>
        read.data === null
          ? read
          : {
              data: read.data.map((row) => ({ ...row, fixed_at: null })),
              error: null,
            },
      );
  if (error) {
    if (isMissingTable(error)) return "notYet";
    throw error;
  }
  return (data ?? []).map((row) => ({
    listId: row.list_id,
    itemId: row.id,
    templateItemId: row.template_item_id,
    label: row.label,
    unit: row.unit,
    min: row.min_value,
    max: row.max_value,
    reading: row.reading,
    doneAt: row.done_at,
    doneBy: row.done_by,
    fixedAt: row.fixed_at,
    outOfRange: isOutOfRange({
      reading: row.reading,
      min: row.min_value,
      max: row.max_value,
    }),
  }));
}

/**
 * The Lists tab's count: the open lists `actorId` holds (`public.my_open_lists`,
 * with the secret key, since under RLS a list manager would count every list).
 * None before the migration reaches the project.
 */
export async function countMyOpenLists(
  actorId: string,
  businessId: string,
): Promise<number> {
  const { data, error } = await createAdminClient().rpc("my_open_lists", {
    actor: actorId,
    business: businessId,
  });
  if (error) {
    if (isMissingFunction(error)) return 0;
    throw error;
  }
  return data ?? 0;
}

const savedSchema = z.object({ id: z.string(), version: z.int() });

const openingsSchema = z.array(
  z.object({
    schedule: z.string(),
    openings: z.array(
      z.object({
        occursOn: z.string(),
        opensAt: z.string(),
        dueAt: z.string(),
      }),
    ),
  }),
);

/** Instants as the screens compare them: ISO, in UTC. */
const iso = (stamp: string) => new Date(stamp).toISOString();

/**
 * The next three openings of each of a template's times, as the database's
 * minute job will open them (`public.next_list_openings`, with the secret key
 * for `actorId`, a list manager or the team). Empty when it can't say: the
 * migration not on this project yet, or not theirs to read.
 */
export async function nextListOpenings(
  actorId: string,
  templateId: string,
  at?: Date,
): Promise<ScheduleOpenings> {
  const { data, error } = await createAdminClient().rpc("next_list_openings", {
    actor: actorId,
    template: templateId,
    ...atTime(at),
  });
  if (error) {
    if (
      !isMissingFunction(error) &&
      error.code !== "P0002" &&
      error.code !== "42501"
    ) {
      console.error("reading a template's next openings failed", error.message);
    }
    return {};
  }
  const parsed = openingsSchema.safeParse(data);
  if (!parsed.success) return {};
  return Object.fromEntries(
    parsed.data.map((row) => [
      row.schedule,
      row.openings.map((opening) => ({
        occursOn: opening.occursOn,
        opensAt: iso(opening.opensAt),
        dueAt: iso(opening.dueAt),
        shiftId: null,
      })),
    ]),
  );
}

/**
 * Creates or saves a template with its items and times
 * (`public.save_list_template`). `seenVersion` is the version the editor read:
 * a save behind it is refused ("changed"). The function gives back the id and
 * the version; the items' ids, which the editor needs for its next save, are
 * read after it, and a save that something else followed at once reads as
 * "changed", since the editor's next save would be refused anyway. Once the
 * function has saved, a failure after it carries the template's id
 * (`saved`), so a new one is never made again by the next save.
 */
export async function saveListTemplate(
  actorId: string,
  businessId: string,
  input: ListTemplateInput,
  seenVersion?: number,
): Promise<ListWrite<SavedTemplate>> {
  let template: ReturnType<typeof templateForSave>;
  try {
    template = templateForSave(input);
  } catch {
    return refused("invalid");
  }
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("save_list_template", {
    actor: actorId,
    business: businessId,
    template: template as Json,
    ...(seenVersion === undefined ? {} : { seen_version: seenVersion }),
  });
  if (error) return refused(failureOf(error));
  const saved = savedSchema.safeParse(data);
  if (!saved.success) return refused("failed");
  const [now, items, schedules, openings] = await Promise.all([
    admin
      .from("list_templates")
      .select("version")
      .eq("id", saved.data.id)
      .eq("business_id", businessId)
      .maybeSingle(),
    admin
      // bounded: one template's items, at most 60.
      .from("list_template_items")
      .select("id")
      .eq("template_id", saved.data.id)
      .eq("business_id", businessId)
      .order("position"),
    admin
      // bounded: one template's times, at most 7.
      .from("list_schedules")
      .select("id")
      .eq("template_id", saved.data.id)
      .eq("business_id", businessId)
      .order("position"),
    nextListOpenings(actorId, saved.data.id),
  ]);
  if (now.error || items.error || schedules.error) {
    console.error(
      "reading a saved template failed",
      (now.error ?? items.error ?? schedules.error)?.message,
    );
    return { ...refused("failed"), saved: saved.data.id };
  }
  if (now.data?.version !== saved.data.version) {
    return { ...refused("changed"), saved: saved.data.id };
  }
  return {
    ok: true,
    value: {
      ...saved.data,
      items: (items.data ?? []).map((row) => row.id),
      schedules: (schedules.data ?? []).map((row) => row.id),
      openings,
    },
  };
}

/** Removes a template from the screens (`public.archive_list_template`). */
export async function archiveListTemplate(
  actorId: string,
  templateId: string,
): Promise<ListWrite<null>> {
  const { error } = await createAdminClient().rpc("archive_list_template", {
    actor: actorId,
    template: templateId,
  });
  return error ? refused(failureOf(error)) : { ok: true, value: null };
}

/** Brings a removed template back: the undo (`public.restore_list_template`). */
export async function restoreListTemplate(
  actorId: string,
  templateId: string,
): Promise<ListWrite<null>> {
  const { error } = await createAdminClient().rpc("restore_list_template", {
    actor: actorId,
    template: templateId,
  });
  return error ? refused(failureOf(error)) : { ok: true, value: null };
}

/** Sends a list now (`public.send_list`). Returns its id. */
export async function sendList(
  actorId: string,
  businessId: string,
  input: SendInput,
  at?: Date,
): Promise<ListWrite<string>> {
  const list = sendInput.safeParse(input);
  if (!list.success) return refused("invalid");
  const { data, error } = await createAdminClient().rpc("send_list", {
    actor: actorId,
    business: businessId,
    list: list.data as Json,
    ...atTime(at),
  });
  if (error) return refused(failureOf(error));
  return typeof data === "string"
    ? { ok: true, value: data }
    : refused("failed");
}

/**
 * Fills an item, or clears it with null (`public.set_list_item`). Callers check
 * the result against the item's kind first (`itemResult`). Returns the list's
 * progress. `fixing` fixes an item of a finished list in place instead
 * (`public.fix_list_item`, L6b-1): the list stays finished, the change is the
 * actor's and marked fixed; "keepRequired" for a required item it would
 * empty, "reopened" once the list was opened again meanwhile, and "notYet"
 * before 20261116000300_lists_fix.sql reaches the project.
 */
export async function setListItem(
  actorId: string,
  itemId: string,
  result: ItemResult,
  options: { fixing?: boolean; at?: Date } = {},
): Promise<ListWrite<ListProgress, ItemFailure>> {
  const fixing = options.fixing === true;
  const { data, error } = await createAdminClient().rpc(
    fixing ? "fix_list_item" : "set_list_item",
    {
      actor: actorId,
      item: itemId,
      result: result as Json,
      ...atTime(options.at),
    },
  );
  if (error) {
    return refused(
      itemFailureOf(error, fixing, fixing ? "a list fix" : "a lists write"),
    );
  }
  const progress = listProgressSchema.safeParse(data);
  return progress.success
    ? { ok: true, value: progress.data }
    : refused("failed");
}

type ListChange =
  | "finish_list"
  | "cancel_list"
  | "cancel_unstarted_list"
  | "reopen_list";

async function changeList(
  change: ListChange,
  actorId: string,
  listId: string,
  at?: Date,
): Promise<ListWrite<null>> {
  const { error } = await createAdminClient().rpc(change, {
    actor: actorId,
    list: listId,
    ...atTime(at),
  });
  return error ? refused(failureOf(error)) : { ok: true, value: null };
}

/** Finishes an open list once every required item is done ("left" otherwise). */
export function finishList(
  actorId: string,
  listId: string,
  at?: Date,
): Promise<ListWrite<null>> {
  return changeList("finish_list", actorId, listId, at);
}

/** Cancels an open list: whoever sent it, the department that asked, list managers. */
export function cancelList(
  actorId: string,
  listId: string,
  at?: Date,
): Promise<ListWrite<null>> {
  return changeList("cancel_list", actorId, listId, at);
}

/**
 * Takes back a list just sent: cancels it as `cancelList` does, only while
 * nobody has started it ("finished" once someone has: an item done or
 * commented). Checked under the list's lock, so a tick and the undo never
 * cross (`public.cancel_unstarted_list`).
 */
export function cancelUnstartedList(
  actorId: string,
  listId: string,
  at?: Date,
): Promise<ListWrite<null>> {
  return changeList("cancel_unstarted_list", actorId, listId, at);
}

/**
 * Opens a finished or cancelled list again: whoever did it within
 * `REOPEN_MINUTES` (the undo), or a list manager at any time.
 */
export function reopenList(
  actorId: string,
  listId: string,
  at?: Date,
): Promise<ListWrite<null>> {
  return changeList("reopen_list", actorId, listId, at);
}

/**
 * Passes an open list to another department of its business, with a note if
 * there is one (`public.pass_list`): whoever holds it, or a list manager.
 * "invalid" for the department holding it already, a removed one, or a note
 * too long; "finished" once it is closed.
 */
export async function passList(
  actorId: string,
  input: PassInput,
  at?: Date,
): Promise<ListWrite<null>> {
  const pass = passInput.safeParse(input);
  if (!pass.success) return refused("invalid");
  const { error } = await createAdminClient().rpc("pass_list", {
    actor: actorId,
    list: pass.data.list,
    department: pass.data.department,
    ...(pass.data.note ? { pass_note: pass.data.note } : {}),
    ...atTime(at),
  });
  return error ? refused(failureOf(error)) : { ok: true, value: null };
}

/** What `public.receive_list` answers: how many items came short and over. */
const receiptCounts = z.object({
  short: z.int().min(0),
  over: z.int().min(0),
});

/**
 * Confirms what came of a finished order that asks it (D2a,
 * `public.receive_list`): a list manager, whoever sent it, or someone of the
 * department that asked. `came` counts the check items counted; the rest
 * keep their last count, or what was given. Says how many items came short
 * and how many over. "reopened" when the order was opened again meanwhile.
 */
export async function receiveList(
  actorId: string,
  input: ReceiveInput,
  at?: Date,
): Promise<ListWrite<{ short: number; over: number } | null, ReceiptFailure>> {
  const receipt = receiveInput.safeParse(input);
  if (!receipt.success) return refused("invalid");
  const { data, error } = await createAdminClient().rpc("receive_list", {
    actor: actorId,
    list: receipt.data.list,
    came: receipt.data.came,
    ...atTime(at),
  });
  if (error) return refused(receiptFailureOf(error));
  // Written either way: counts it can't read are unknown, never none, and
  // never a refusal, which would have it confirmed again.
  const counts = receiptCounts.safeParse(data);
  return { ok: true, value: counts.success ? counts.data : null };
}
