import {
  addMonths,
  canConfirm,
  confirmableCount,
  entryToConfirm,
  monthOf,
  monthRange,
  type WaitingGroup,
  waitingGroupOf,
} from "@domain/time-clock";
import { clockAt } from "@domain/today";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The hours waiting for approval counted in the database (the measuring
 * plan's fix F6), against the local database: Today's clock row says the
 * same number as before for everyone. Before is the read it was
 * (`getEntriesToConfirm`: the business's entries since the window's start,
 * not cancelled, with a time made without a code or set by oneself), as the
 * viewer under RLS, kept by the app's rule (`entryToConfirm`, then
 * `canConfirm`) one entry at a time. After is
 * `public.entries_to_confirm_counts` as the viewer, its at most four groups
 * through `confirmableCount`. On the seeded data (the demo businesses'
 * hours, as each of their people, over last month's window and over all of
 * it) and on a business made here past a thousand waiting entries, with
 * every proof, approvals before, at and after the departure, open shifts,
 * cancelled ones and a neighbour. CI's database job runs it
 * (`pnpm test:db`), in one transaction it rolls back.
 */

const sql = postgres(
  process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  { max: 1, onnotice: () => {} },
);

afterAll(() => sql.end());

class Rollback extends Error {}
type Tx = postgres.TransactionSql;

async function rolledBack(run: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await sql.begin(async (tx) => {
      await tx`set local timezone = 'UTC'`;
      await run(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

/** `run` as `viewer`, signed in, under RLS. */
async function asViewer<T>(
  tx: Tx,
  viewer: string,
  run: () => Promise<T>,
): Promise<T> {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: viewer, role: "authenticated" })}, true)`;
  await tx`set local role authenticated`;
  try {
    return await run();
  } finally {
    await tx`reset role`;
  }
}

type Viewer = { userId: string; role: string; perms: string[] };

/** The viewer as the app sees them in the business: role and permissions. */
async function viewerIn(
  tx: Tx,
  userId: string,
  business: string,
): Promise<Viewer | null> {
  const [member] = await tx<{ role: string }[]>`
    select m.role::text as role from public.memberships m
    where m.business_id = ${business} and m.user_id = ${userId} and m.active`;
  if (!member) return null;
  const perms = await asViewer(tx, userId, async () => {
    const [row] = await tx<{ perms: string[] | null }[]>`
      select public.my_permissions(${business}::uuid) as perms`;
    return row?.perms ?? [];
  });
  return { userId, role: member.role, perms };
}

/**
 * Before: the entries one by one, as `currentEntriesToConfirm` kept them
 * (the count), and the same rows folded into groups by the app's own rule
 * (`waitingGroupOf`), in the function's order: whose and whether only an
 * owner approves come from TypeScript, not from the SQL under test.
 */
async function oneByOne(
  tx: Tx,
  viewer: Viewer,
  business: string,
  since: Date,
): Promise<{ count: number; groups: WaitingGroup[] }> {
  const rows = await asViewer(
    tx,
    viewer.userId,
    () => tx<
      {
        user_id: string;
        in_proof: string | null;
        out_proof: string | null;
        confirmed_at: string | null;
        clock_out: string | null;
      }[]
    >`
      select e.user_id::text as user_id, e.in_proof, e.out_proof,
        to_json(e.confirmed_at) #>> '{}' as confirmed_at,
        to_json(e.clock_out) #>> '{}' as clock_out
      from public.time_entries e
      where e.business_id = ${business}
        and e.cancelled_at is null
        and e.clock_in >= ${since.toISOString()}::timestamptz
        and (e.in_proof in ('none', 'self') or e.out_proof in ('none', 'self'))`,
  );
  const entries = rows.map((row) => ({
    userId: row.user_id,
    inProof: row.in_proof as Parameters<typeof entryToConfirm>[0]["inProof"],
    outProof: row.out_proof as Parameters<typeof entryToConfirm>[0]["outProof"],
    confirmedAt: row.confirmed_at,
    clockOut: row.clock_out,
  }));
  const count = entries.filter((entry) => {
    const toConfirm = entryToConfirm(entry);
    return (
      toConfirm !== null &&
      canConfirm(
        toConfirm,
        entry.userId,
        viewer as Parameters<typeof canConfirm>[2],
      )
    );
  }).length;
  const folded = new Map<string, WaitingGroup>();
  for (const entry of entries) {
    const group = waitingGroupOf(entry, viewer.userId);
    if (!group) continue;
    const key = `${group.own}/${group.ownerOnly}`;
    const known = folded.get(key);
    if (known) known.entries += 1;
    else folded.set(key, { ...group, entries: 1 });
  }
  const groups = [...folded.values()].sort(
    (a, b) =>
      Number(a.own) - Number(b.own) ||
      Number(a.ownerOnly) - Number(b.ownerOnly),
  );
  return { count, groups };
}

/** After: the function's groups, through `confirmableCount`. */
async function counted(
  tx: Tx,
  viewer: Viewer,
  business: string,
  since: Date,
): Promise<{ count: number; groups: WaitingGroup[] }> {
  const rows = await asViewer(
    tx,
    viewer.userId,
    () => tx<{ own: boolean; owner_only: boolean; entries: number }[]>`
      select c.own, c.owner_only, c.entries
      from public.entries_to_confirm_counts(
        ${business}::uuid, ${since.toISOString()}::timestamptz) c`,
  );
  const groups = rows.map((row) => ({
    own: row.own,
    ownerOnly: row.owner_only,
    entries: row.entries,
  }));
  return {
    count: confirmableCount(
      groups,
      viewer as Parameters<typeof confirmableCount>[1],
    ),
    groups,
  };
}

const BUSINESS = "f6f6db00-0000-4000-b000-00000000000a";
const NEIGHBOUR = "f6f6db00-0000-4000-b000-00000000000b";
const person = (n: number) =>
  `f6f6db00-0000-4000-a000-${n.toString().padStart(12, "0")}`;
const PEOPLE = 64;
const OWNER = person(100);
const MANAGER = person(101);
const LEAD = person(102);
const ACCOUNTANT = person(103);
const NEIGHBOUR_OWNER = person(104);

/**
 * A business of 64 workers, an owner, a manager, a lead with clock.edit of
 * their own and the accountant, and a neighbour: 45 days of hours each,
 * every proof in turn, approvals before, at and after the departure, the
 * last day still open for some, and cancelled ones.
 */
async function busyBusiness(tx: Tx) {
  await tx`
    insert into auth.users (id, aud, role, phone)
    select (${"f6f6db00-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid,
      'authenticated', 'authenticated', '97250047' || lpad(n::text, 4, '0')
    from generate_series(0, 104) as n
    where n < ${PEOPLE} or n >= 100`;
  await tx`
    insert into public.businesses (id, slug, name)
    values (${BUSINESS}, 'etcdb-a', 'Entries to confirm A'),
      (${NEIGHBOUR}, 'etcdb-b', 'Entries to confirm B')`;
  await tx`
    insert into public.business_modules (business_id, module_key, enabled, settings)
    values (${BUSINESS}, 'time_clock', true, '{}'), (${NEIGHBOUR}, 'time_clock', true, '{}')
    on conflict (business_id, module_key) do update set enabled = true`;
  await tx`
    insert into public.memberships (business_id, user_id, role)
    select ${BUSINESS}::uuid, (${"f6f6db00-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid, 'worker'
    from generate_series(0, ${PEOPLE - 1}) as n`;
  await tx`
    insert into public.memberships (business_id, user_id, role, perms)
    values (${BUSINESS}, ${OWNER}, 'owner', '{}'),
      (${BUSINESS}, ${MANAGER}, 'manager', '{}'),
      (${BUSINESS}, ${LEAD}, 'worker', '{clock.edit}'),
      (${BUSINESS}, ${ACCOUNTANT}, 'accountant', '{}'),
      (${NEIGHBOUR}, ${NEIGHBOUR_OWNER}, 'owner', '{}'),
      (${NEIGHBOUR}, ${ACCOUNTANT}, 'accountant', '{}')`;
  // Day d for each of the workers, the owner, the manager and the lead:
  // the proofs in turn, and an approval never, an hour in, at the
  // departure or after it. Each one's last day is still open for a third.
  await tx`
    insert into public.time_entries (business_id, user_id, clock_in, clock_out,
      in_proof, out_proof, confirmed_at)
    select ${BUSINESS}::uuid, p.id,
      timestamptz '2026-10-20 05:00:00+00' + d * interval '1 day',
      case when d = 44 and p.n % 3 = 0 then null
        else timestamptz '2026-10-20 13:00:00+00' + d * interval '1 day' end,
      (array['none', 'self', 'scan', 'typed', 'none', 'manager'])[1 + (p.n + d) % 6],
      case when d = 44 and p.n % 3 = 0 then null
        else (array['none', 'self', 'scan', 'owner', 'none'])[1 + (p.n * 7 + d) % 5] end,
      case (p.n + d * 3) % 4
        when 0 then null
        when 1 then timestamptz '2026-10-20 06:00:00+00' + d * interval '1 day'
        when 2 then case when d = 44 and p.n % 3 = 0 then null
          else timestamptz '2026-10-20 13:00:00+00' + d * interval '1 day' end
        else timestamptz '2026-10-20 14:00:00+00' + d * interval '1 day' end
    from (
      select n, (${"f6f6db00-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid as id
      from generate_series(0, 102) as n
      where n < ${PEOPLE} or n between 100 and 102
    ) as p
    cross join generate_series(0, 44) as d`;
  // Some cancelled, each with its end.
  await tx`
    update public.time_entries e
    set cancelled_at = e.clock_out + interval '1 hour', cancel_reason = 'Entered twice'
    where e.business_id = ${BUSINESS} and e.clock_out is not null
      and extract(day from e.clock_in) = 3`;
  // The neighbour's, which nobody here counts.
  await tx`
    insert into public.time_entries (business_id, user_id, clock_in, clock_out, in_proof, out_proof)
    select ${NEIGHBOUR}::uuid, ${NEIGHBOUR_OWNER}::uuid,
      timestamptz '2026-10-20 05:00:00+00' + d * interval '1 day',
      timestamptz '2026-10-20 13:00:00+00' + d * interval '1 day', 'none', 'none'
    from generate_series(0, 44) as d`;
}

describe("the hours waiting for approval, counted in the database (fix F6)", () => {
  it("says the same number as before on the seeded data, as each of its people", async () => {
    await rolledBack(async (tx) => {
      const businesses = await tx<{ id: string; tz: string }[]>`
        select b.id::text as id, b.timezone as tz
        from public.businesses b
        where exists (
          select 1 from public.time_entries e where e.business_id = b.id)
        order by b.id`;
      const now = new Date();
      let checked = 0;
      for (const business of businesses) {
        const people = await tx<{ id: string }[]>`
          select m.user_id::text as id from public.memberships m
          where m.business_id = ${business.id} and m.active
          order by m.user_id`;
        const month = monthOf(clockAt(now, business.tz).date);
        const windows = [
          monthRange(addMonths(month, -1), business.tz).from,
          new Date("2020-01-01T00:00:00Z"),
        ];
        for (const { id } of people) {
          const viewer = await viewerIn(tx, id, business.id);
          if (!viewer) continue;
          for (const since of windows) {
            const before = await oneByOne(tx, viewer, business.id, since);
            const after = await counted(tx, viewer, business.id, since);
            const label = `${viewer.role} ${id} in ${business.id} since ${since.toISOString()}`;
            expect(after.count, label).toBe(before.count);
            expect(after.groups, label).toEqual(before.groups);
            expect(after.groups.length).toBeLessThanOrEqual(4);
            checked += 1;
          }
        }
      }
      expect(businesses.length).toBeGreaterThan(0);
      expect(checked).toBeGreaterThan(0);
    });
  }, 120_000);

  it("says the same past a thousand waiting entries, for each who reads", async () => {
    await rolledBack(async (tx) => {
      await busyBusiness(tx);
      const since = new Date("2026-10-31T22:00:00.000Z");
      const all = new Date("2026-01-01T00:00:00.000Z");
      const results = new Map<string, number>();
      for (const id of [OWNER, MANAGER, LEAD, ACCOUNTANT, person(4)]) {
        const viewer = await viewerIn(tx, id, BUSINESS);
        if (!viewer) throw new Error(`no membership for ${id}`);
        for (const from of [since, all]) {
          const before = await oneByOne(tx, viewer, BUSINESS, from);
          const after = await counted(tx, viewer, BUSINESS, from);
          const label = `${viewer.role} since ${from.toISOString()}`;
          expect(after.count, label).toBe(before.count);
          // Each group as the app's rule folds the rows the viewer reads,
          // the accountant's and the worker's too, whom only the app's
          // gate keeps at none.
          expect(after.groups, label).toEqual(before.groups);
          expect(before.groups.length, label).toBeGreaterThan(0);
          expect(after.groups.length).toBeLessThanOrEqual(4);
          if (from === all) results.set(viewer.role + id, after.count);
        }
      }
      // Past a thousand for the owner (1,055 by hand), and fewer for a
      // manager, who approves neither their own nor what people set for
      // themselves.
      const owner = results.get(`owner${OWNER}`) ?? 0;
      const manager = results.get(`manager${MANAGER}`) ?? 0;
      expect(owner).toBeGreaterThan(1000);
      expect(manager).toBeGreaterThan(0);
      expect(manager).toBeLessThan(owner);
      // Nothing for the accountant or a worker, who don't edit the clock.
      expect(results.get(`accountant${ACCOUNTANT}`)).toBe(0);
      expect(results.get(`worker${person(4)}`)).toBe(0);
      // The neighbour's owner counts their own business alone.
      const neighbour = await viewerIn(tx, NEIGHBOUR_OWNER, NEIGHBOUR);
      if (!neighbour) throw new Error("no neighbour");
      expect((await counted(tx, neighbour, BUSINESS, all)).groups).toEqual([]);
      expect((await counted(tx, neighbour, NEIGHBOUR, all)).count).toBe(45);
    });
  }, 120_000);
});
