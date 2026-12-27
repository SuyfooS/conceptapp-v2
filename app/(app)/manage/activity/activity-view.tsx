import {
  type ActivityActor,
  type ActivityDay,
  type ActivityEntry,
  type ActivityListFix,
  type ActivityOrderWhere,
  type ActivityRecipient,
  type ActivityShift,
  breakFitKind,
  type ClockTimes,
  type FieldChange,
  type ListFixValues,
} from "@domain/activity";
import { dateIn } from "@domain/availability";
import { WEEKDAY_KEYS } from "@domain/availability-form";
import { accentTokens } from "@domain/color";
import { numberRange, signed } from "@domain/lists";
import {
  type ModuleKey,
  type ModuleManifest,
  type Role,
  readModuleSettings,
} from "@domain/modules";
import type { CompReason, LineCancelReason } from "@domain/orders";
import { isModuleArea } from "@domain/role-access";
import { describeSettings, textSettingShown } from "@domain/settings-form";
import { shabbatCityOf, timeIn } from "@domain/shabbat";
import { manifests } from "@modules/registry";
import { accentProps } from "@ui/accent";
import { Button } from "@ui/button";
import { cn } from "@ui/cn";
import { EmptyState } from "@ui/empty-state";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { pageGlowClass } from "@ui/page-glow";
import { PersonAvatar } from "@ui/person-row";
import { History, ShieldCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import { useFormatter } from "next-intl";
import type { ReactNode } from "react";
import { useFullDate, useShekels } from "../../clock/pay/pay-parts";
import { type AppWording, translator } from "../../wording";

export type ActivityPaths = {
  manage: string;
  /** This screen, for the newest page and the cursor of an older one. */
  self: string;
  business: string;
  /**
   * The team's hours, where the clock's lines lead: only for whoever opens
   * them (clock.edit, the roles plan's R4, with the clock on). A pay holder
   * lowered on the clock still reads those lines, as plain text.
   */
  clockTeam?: string;
  /** The business's departments, where their lines lead. */
  departments: string;
  /**
   * The menu's screens, where its lines lead while taking orders is on
   * (waiter mode P2): the menu, its categories and its places.
   */
  menu?: { items: string; categories: string; places: string };
  /** Who sees pay, where its lines lead: the owner's alone. */
  access?: string;
  /**
   * Roles and permissions, where a role's switched permission leads: the
   * owner's alone (the roles plan's R9).
   */
  roles?: string;
  /** The hours for payroll, where a wage's line leads (only pay holders read it). */
  pay?: string;
};

/**
 * A setting or detail as words. Without `values` the label says it all ("changed
 * the shifts"); `from` is left out when nothing says what it was.
 */
type Change = {
  key: string;
  label: string;
  values?: { from?: ReactNode; to: ReactNode };
};

type Described = {
  what: ReactNode;
  notes: ReactNode[];
  changes: Change[];
  href?: string;
};

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** Each write to someone's days away, by its words under `actions.clock`. */
const ABSENCE_WORDS = {
  "clock.absence_add": "absenceAdd",
  "clock.absence_change": "absenceChange",
  "clock.absence_remove": "absenceRemove",
  "clock.absence_restore": "absenceRestore",
} as const;
const HEX = /^#[0-9a-f]{6}$/i;

const th = "px-4 py-3 text-start font-medium text-ink-2 text-sm";
const td = "border-line border-t px-4 py-3 align-top";

/** The colour a business picked, as a dot in that colour, readable or not by eye. */
function Swatch({ hex, label }: { hex: string; label: string }) {
  return (
    <span
      {...accentProps(accentTokens(hex))}
      className="inline-flex items-center align-middle"
    >
      <span
        aria-hidden="true"
        className="inline-block size-4 rounded-full border border-edge bg-accent"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * Who did it, beside their name: their avatar (a neutral face for nobody
 * known), the ConceptApp team's mark, or a phone for the app itself.
 */
function ActorAvatar({ actor }: { actor: ActivityActor }) {
  if (actor.kind === "team" || actor.kind === "app") {
    return (
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 [&_svg]:size-5"
      >
        {actor.kind === "team" ? <ShieldCheck /> : <Smartphone />}
      </span>
    );
  }
  return <PersonAvatar name={actor.kind === "member" ? actor.name : null} />;
}

/**
 * The business's activity log: who changed what, and when, a day at a time,
 * newest first. A list on phones and tablets, a table with what each change was
 * before and after on a computer. The words are worked out once per line, so
 * every shape says the same. Also on the design demo.
 */
export function ActivityView({
  days,
  timeZone,
  older,
  earlier,
  manageable,
  clockOn,
  departmentsOn,
  everyArea,
  paths,
  wording,
}: {
  days: ActivityDay[];
  timeZone: string;
  /** The cursor of the next older page, or null at the start of the log. */
  older: number | null;
  /** Whether this is an older page rather than the newest. */
  earlier: boolean;
  /** Modules whose settings this business edits on its own screen. */
  manageable: readonly ModuleKey[];
  /** The time clock is on, so its punches, left out here, exist somewhere. */
  clockOn: boolean;
  /**
   * Lists or taking orders are on, so the departments have their screen to
   * link to.
   */
  departmentsOn: boolean;
  /**
   * The reader reads every area's rows (`readsEveryLogArea`), so the words
   * may promise the settings', the team's and the schedule's changes; else
   * they speak of the reader's own areas, which are all the log shows them.
   */
  everyArea: boolean;
  paths: ActivityPaths;
  /** The business's words. */
  wording: AppWording;
}) {
  const t = translator(wording, "app.manage.activity");
  const tRoles = translator(wording, "app.team.roles");
  const tm = translator(wording, "modules");
  const tAbsences = translator(wording, "app.clock.absences");
  const tCities = translator(wording, "cities");
  const tDays = translator(wording, "days");
  const tDetails = translator(wording, "app.manage.business");
  const tManage = translator(wording, "app.manage");
  const tAccess = translator(wording, "app.manage.roles");
  const tDocuments = translator(wording, "app.chat.documents");
  const format = useFormatter();
  const shekels = useShekels();
  const fullDate = useFullDate();

  const dayName = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "long",
      day: "numeric",
      month: "numeric",
      timeZone: "UTC",
    });
  const shortDate = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      day: "numeric",
      month: "numeric",
      timeZone: "UTC",
    });
  /** Someone a line names, or who did it: the app itself among them. */
  const who = (person: ActivityActor) =>
    person.kind === "member"
      ? (person.name ?? t("who.noName"))
      : t(`who.${person.kind}`);
  const tTeam = translator(wording, "app.team");
  /**
   * A role in the business's words, or a role it named by its name then,
   * with the role it is built on (the roles plan's R11b).
   */
  const roleName = (role: Role, named?: string) =>
    named
      ? tTeam("namedRole", { name: named, role: tRoles(role) })
      : tRoles(role);
  const names = (list: readonly string[]) =>
    format.list(list, { type: "conjunction" });
  /** Where an order was: a place by its name then, or a takeaway by its number. */
  const orderWhere = (where: ActivityOrderWhere) =>
    where.kind === "place"
      ? t("actions.order.place", { name: where.name })
      : t("actions.order.takeaway", { number: where.number });
  /** Who a list went to: "to the kitchen", "to Noa", "to the workers". */
  const sentTo = (to: ActivityRecipient) => {
    switch (to.kind) {
      case "person":
        return t("actions.lists.to.person", { person: who(to.person) });
      case "department":
        return to.name
          ? t("actions.lists.to.department", { name: to.name })
          : t("actions.lists.to.departmentUnknown");
      case "shift":
        return t("actions.lists.to.shift");
      case "role":
        return to.name
          ? t("actions.lists.to.namedRole", { name: to.name })
          : t("actions.lists.to.role", { role: to.role ?? "other" });
    }
  };
  const moduleWords = (key: string, part: string) => `${key}.${part}` as never;
  const moduleName = (key: string) =>
    tm.has(moduleWords(key, "name"))
      ? tm(moduleWords(key, "name"))
      : t("aModule");
  const shiftWords = (shift: ActivityShift) =>
    t("shift", { name: shift.name, day: dayName(shift.day) });
  const clockDay = (times: ClockTimes) =>
    dayName(dateIn(new Date(times.clockIn), timeZone));
  const clockTime = (instant: string) => timeIn(new Date(instant), timeZone);
  const hours = (times: ClockTimes) =>
    times.clockOut
      ? t.rich("times", {
          ltr,
          in: clockTime(times.clockIn),
          out: clockTime(times.clockOut),
        })
      : t.rich("timesOpen", { ltr, in: clockTime(times.clockIn) });
  /** A break's times; one still open says it hadn't ended, not "no clock-out". */
  const breakHours = (times: ClockTimes) =>
    times.clockOut
      ? hours(times)
      : t.rich("actions.clock.breakOpen", {
          ltr,
          in: clockTime(times.clockIn),
        });
  /** Why hours were added, corrected or cancelled, as its own line under the change. */
  const reasonNotes = (note: string | null): ReactNode[] =>
    note ? [t("actions.clock.reason", { note })] : [];
  /**
   * Where a shift's line leads: the person's hours in the month the shift is
   * in, for whoever opens the team's hours; the team's hours when the row
   * can't say whose.
   */
  const personHours = (personId: string | null, clockIn: string) =>
    paths.clockTeam && personId
      ? `${paths.clockTeam}/${personId}?month=${dateIn(new Date(clockIn), timeZone).slice(0, 7)}`
      : paths.clockTeam;
  /**
   * What a team change took off someone, a count apiece: the shifts freed,
   * the swap requests cancelled, and those open again (Orel, 15 November
   * 2026), as the person page said them to whoever removed them.
   */
  const leftNotes = (left: {
    shifts: number;
    swaps: number;
    reopened: number;
  }): ReactNode[] => [
    ...(left.shifts > 0
      ? [t("actions.member.shiftsOff", { count: left.shifts })]
      : []),
    ...(left.swaps > 0
      ? [t("actions.member.swapsOff", { count: left.swaps })]
      : []),
    ...(left.reopened > 0
      ? [t("actions.member.swapsReopened", { count: left.reopened })]
      : []),
  ];

  /** A module's setting as words, from what its manifest says the field is. */
  function settingChanges(module: string, changes: FieldChange[]): Change[] {
    const manifest: ModuleManifest | undefined = manifests.find(
      (m) => m.key === module,
    );
    if (!manifest) {
      return [{ key: "advanced", label: t("advanced") }];
    }
    const fields = describeSettings(manifest.settings);
    const defaults = readModuleSettings(manifest, {}) as Record<
      string,
      unknown
    >;
    let advanced = false;
    const words: Change[] = [];
    // In the order the settings screen shows them.
    const order = (key: string) => {
      const index = fields.findIndex((f) => f.key === key);
      return index === -1 ? fields.length : index;
    };
    const ordered = [...changes].sort((a, b) => order(a.key) - order(b.key));
    for (const change of ordered) {
      const field = fields.find((f) => f.key === change.key);
      const label = tm.has(moduleWords(module, `settings.${change.key}.label`))
        ? tm(moduleWords(module, `settings.${change.key}.label`))
        : null;
      if (!field || label === null) {
        advanced = true;
        continue;
      }
      if (
        field.kind === "editor" &&
        (field.editor === "positions" || field.editor === "shifts")
      ) {
        words.push({ key: change.key, label: t("changedList", { label }) });
        continue;
      }
      const value = (raw: unknown): ReactNode => {
        switch (field.kind) {
          case "toggle":
            return raw === true ? t("yes") : t("no");
          case "choice": {
            const option = moduleWords(
              module,
              `settings.${change.key}.options.${String(raw)}`,
            );
            return tm.has(option) ? tm(option) : String(raw);
          }
          case "editor": {
            if (field.editor === "weekday" && typeof raw === "number") {
              const day = WEEKDAY_KEYS[raw];
              return day ? tDays(`${day}.long`) : String(raw);
            }
            return <span dir="ltr">{String(raw)}</span>;
          }
          case "number":
            return <span dir="ltr">{String(raw)}</span>;
          case "text": {
            // Nothing typed reads as such; a link, a phone or digits left
            // to right, the phone as people write it (`textSettingShown`).
            const shown = textSettingShown(raw, field.entry);
            if (shown === null) return t("notSet");
            return shown.ltr ? <span dir="ltr">{shown.text}</span> : shown.text;
          }
          default:
            return String(raw);
        }
      };
      // Never set: it had the module's default. Unknown: say only what it is now.
      const before = change.from === null ? defaults[change.key] : change.from;
      words.push({
        key: change.key,
        label,
        values:
          before === undefined
            ? { to: value(change.to) }
            : { from: value(before), to: value(change.to) },
      });
    }
    if (advanced) words.push({ key: "advanced", label: t("advanced") });
    return words;
  }

  function detailValue(key: string, value: unknown, label: string): ReactNode {
    if (key === "accent") {
      return typeof value === "string" && HEX.test(value) ? (
        <Swatch hex={value} label={label} />
      ) : (
        "—"
      );
    }
    if (key === "shabbatCity") {
      const city = shabbatCityOf(value);
      return city ? tCities(city) : t("noCity");
    }
    if (key === "address") {
      return typeof value === "string" ? value : t("noAddress");
    }
    return typeof value === "string" ? value : "—";
  }

  /** A fixed item's value as its list shows it (L6b-1). */
  function fixValue(
    item: ActivityListFix,
    field: "checked" | "given" | "reading",
    values: ListFixValues,
  ): ReactNode {
    switch (field) {
      case "checked":
        return values.checked
          ? t("actions.lists.fixValue.checked")
          : t("actions.lists.fixValue.unchecked");
      case "given":
        return values.given === null ? (
          t("actions.lists.fixValue.empty")
        ) : (
          <span dir="ltr">{values.given}</span>
        );
      case "reading":
        return values.reading === null ? (
          t("actions.lists.fixValue.empty")
        ) : (
          <span dir="ltr">
            {`${signed(values.reading)}${item.unit ? ` ${item.unit}` : ""}`}
          </span>
        );
    }
  }

  /**
   * What a fix changed in one item (L6b-1), as the log's changes: its value
   * before and after (an order's count, else its reading, else its tick),
   * then that its answer, comment or photo changed. `named` puts the item's
   * name on each, for a line of several items.
   */
  function fixChanges(
    item: ActivityListFix,
    key: string,
    named: boolean,
  ): Change[] {
    const field = item.fields.includes("given")
      ? "given"
      : item.fields.includes("reading")
        ? "reading"
        : item.fields.includes("checked")
          ? "checked"
          : null;
    const value: Change[] = field
      ? [
          {
            key: `${key}:${field}`,
            label: named ? item.label : t(`actions.lists.fixField.${field}`),
            values: {
              from: fixValue(item, field, item.from),
              to: fixValue(item, field, item.to),
            },
          },
        ]
      : [];
    const others = (["answer", "comment", "photo"] as const)
      .filter((other) => item.fields.includes(other))
      .map((other) => {
        const what = t(`actions.lists.fixOther.${other}`);
        return {
          key: `${key}:${other}`,
          label: named
            ? t("actions.lists.fixOtherOf", { label: item.label, what })
            : what,
        };
      });
    return [...value, ...others];
  }

  function describe(entry: ActivityEntry): Described {
    const { line } = entry;
    const plain = (what: ReactNode, href?: string): Described => ({
      what,
      notes: [],
      changes: [],
      href,
    });
    switch (line.action) {
      case "business.create":
        return plain(t("actions.business.create", { invites: line.invites }));
      case "business.details":
        return {
          what: t("actions.business.details"),
          notes: [],
          href: paths.business,
          changes: line.changes.map((change) => {
            return {
              key: change.key,
              label: tDetails(`${change.key}.label`),
              values: {
                from: detailValue(change.key, change.from, t("accentOld")),
                to: detailValue(change.key, change.to, t("accentNew")),
              },
            };
          }),
        };
      case "module.settings":
        return {
          what: t("actions.module.settings", {
            module: moduleName(line.module),
          }),
          notes: [],
          changes: settingChanges(line.module, line.changes),
          href: (manageable as readonly string[]).includes(line.module)
            ? `${paths.manage}/${line.module}`
            : undefined,
        };
      case "wording.change":
        return plain(
          line.to === null
            ? t("actions.wording.clear", { from: line.from ?? "" })
            : t("actions.wording.change", { to: line.to }),
        );
      case "module.enabled":
        return plain(
          t("actions.module.enabled", {
            enabled: String(line.enabled),
            module: moduleName(line.module),
          }),
        );
      case "clock.add":
        return {
          what: line.times.clockOut
            ? t.rich("actions.clock.add", {
                ltr,
                person: who(line.person),
                day: clockDay(line.times),
                in: clockTime(line.times.clockIn),
                out: clockTime(line.times.clockOut),
              })
            : t.rich("actions.clock.addOpen", {
                ltr,
                person: who(line.person),
                day: clockDay(line.times),
                in: clockTime(line.times.clockIn),
              }),
          notes: reasonNotes(line.note),
          changes: [],
        };
      case "clock.correct": {
        // When the fix moved the shift to another day, each side says its day.
        const moved = clockDay(line.from) !== clockDay(line.to);
        const side = (times: ClockTimes) =>
          moved
            ? t.rich("actions.clock.onDay", {
                day: clockDay(times),
                hours: () => hours(times),
              })
            : hours(times);
        const sameHours =
          !moved &&
          clockTime(line.from.clockIn) === clockTime(line.to.clockIn) &&
          (line.from.clockOut && clockTime(line.from.clockOut)) ===
            (line.to.clockOut && clockTime(line.to.clockOut));
        return {
          what: t("actions.clock.correct", {
            person: who(line.person),
            day: clockDay(line.to),
          }),
          notes: reasonNotes(line.note),
          changes: sameHours
            ? []
            : [
                {
                  key: "hours",
                  label: t("actions.clock.hours"),
                  values: { from: side(line.from), to: side(line.to) },
                },
              ],
        };
      }
      case "clock.break_fit":
        return {
          what: t("actions.clock.breakFit", {
            kind: breakFitKind(line.breaks),
            count: line.breaks.length,
            person: who(line.person),
            // The corrected shift's day, as the correction beside it says it;
            // a row from before the start was logged falls back to its first
            // break's.
            day: clockDay({
              clockIn: line.clockIn ?? line.breaks[0].from.clockIn,
              clockOut: null,
            }),
          }),
          notes: [],
          changes: line.breaks.map((pause, index) => ({
            key: `break-${index}`,
            label: t("actions.clock.break"),
            values: {
              from: breakHours(pause.from),
              to: pause.to
                ? breakHours(pause.to)
                : t("actions.clock.breakRemoved"),
            },
          })),
        };
      case "clock.cancel": {
        const values = {
          ltr,
          person: who(line.person),
          day: clockDay(line.times),
          in: clockTime(line.times.clockIn),
        };
        return {
          what: line.times.clockOut
            ? t.rich("actions.clock.cancel", {
                ...values,
                out: clockTime(line.times.clockOut),
              })
            : t.rich("actions.clock.cancelOpen", values),
          notes: reasonNotes(line.note),
          changes: [],
          href: personHours(line.personId, line.times.clockIn),
        };
      }
      case "clock.restore": {
        const values = {
          ltr,
          person: who(line.person),
          day: clockDay(line.times),
          in: clockTime(line.times.clockIn),
        };
        return {
          what: line.times.clockOut
            ? t.rich("actions.clock.restore", {
                ...values,
                out: clockTime(line.times.clockOut),
              })
            : t.rich("actions.clock.restoreOpen", values),
          notes: [],
          changes: [],
          href: personHours(line.personId, line.times.clockIn),
        };
      }
      case "clock.break_edit": {
        // Changed: before and after. Removed: before, and that it went.
        // Added or brought back: its times now.
        const values = line.from
          ? {
              from: breakHours(line.from),
              to: line.to
                ? breakHours(line.to)
                : t("actions.clock.breakRemoved"),
            }
          : line.to
            ? { to: breakHours(line.to) }
            : undefined;
        return {
          what: t("actions.clock.breakEdit", {
            change: line.change,
            person: who(line.person),
            day: clockDay({ clockIn: line.clockIn, clockOut: null }),
          }),
          notes: [
            ...reasonNotes(line.note),
            ...(line.unpaid ? [t("actions.clock.breakUnpaid")] : []),
          ],
          changes: [{ key: "break", label: t("actions.clock.break"), values }],
          href: personHours(line.personId, line.clockIn),
        };
      }
      // Days away: the kind and the days, never the note. The line leads to
      // the person's hours in the month the days start in.
      case "clock.absence_add":
      case "clock.absence_change":
      case "clock.absence_remove":
      case "clock.absence_restore":
        return {
          what: t.rich(`actions.clock.${ABSENCE_WORDS[line.action]}`, {
            ltr,
            person: who(line.person),
            kind: tAbsences(`kinds.${line.kind}`),
            days:
              line.from === line.to
                ? shortDate(line.from)
                : `${shortDate(line.from)}–${shortDate(line.to)}`,
          }),
          notes: [],
          changes: [],
          href:
            paths.clockTeam && line.personId
              ? `${paths.clockTeam}/${line.personId}?month=${line.from.slice(0, 7)}`
              : paths.clockTeam,
        };
      case "clock.confirm":
        return plain(
          t("actions.clock.confirm", { person: who(line.person) }),
          paths.clockTeam,
        );
      case "clock.code.locked":
        return plain(t("actions.clock.codeLocked"));
      // The stations are listed on the team's hours, where they are stopped.
      case "clock.station.add":
        return plain(
          t("actions.clock.stationAdd", { name: line.name }),
          paths.clockTeam,
        );
      case "clock.station.stop":
        return plain(
          line.name
            ? t("actions.clock.stationStop", { name: line.name })
            : t("actions.clock.stationStopPlain"),
          paths.clockTeam,
        );
      case "clock.station.restart":
        return plain(
          line.name
            ? t("actions.clock.stationRestart", { name: line.name })
            : t("actions.clock.stationRestartPlain"),
          paths.clockTeam,
        );
      case "profile.bio_cleared":
        // Never the line itself: the log keeps who and when only.
        return plain(
          t("actions.profile.bioCleared", { person: who(line.person) }),
        );
      case "invite.create":
        return plain(
          line.name && line.role
            ? t("actions.invite.create", {
                name: line.name,
                role: roleName(line.role, line.roleName),
              })
            : line.role
              ? t("actions.invite.createNoName", {
                  role: roleName(line.role, line.roleName),
                })
              : t("actions.invite.createPlain"),
        );
      case "invite.send":
        return plain(
          line.name
            ? t("actions.invite.send", { name: line.name })
            : t("actions.invite.sendNoName"),
        );
      case "invite.cancel":
        return plain(
          line.name && line.role
            ? t("actions.invite.cancel", {
                name: line.name,
                role: roleName(line.role, line.roleName),
              })
            : line.role
              ? t("actions.invite.cancelNoName", {
                  role: roleName(line.role, line.roleName),
                })
              : t("actions.invite.cancelPlain"),
        );
      case "invite.claim":
        return plain(
          line.role
            ? t("actions.invite.claim", {
                role: roleName(line.role, line.roleName),
              })
            : t("actions.invite.claimPlain"),
        );
      // A pasted list invited in one go, and taken back: counts, never who.
      case "invite.import":
        return plain(
          t("actions.invite.import", {
            made: line.made,
            updated: line.updated,
          }),
        );
      case "invite.import_undo":
        return plain(t("actions.invite.importUndo", { count: line.cancelled }));
      // A team change (Orel, 14 November 2026). Someone taken off the team is
      // nameless to the log by then, so their role says who they were; the
      // shifts that came off them, and the swaps cancelled or open again, are
      // counts, never which.
      case "member.remove":
        return {
          what:
            line.person.kind === "member" && line.role
              ? t("actions.member.remove", {
                  person: who(line.person),
                  role: roleName(line.role, line.roleName),
                })
              : line.role
                ? t("actions.member.removeRole", {
                    role: roleName(line.role, line.roleName),
                  })
                : t("actions.member.removePlain"),
          notes: leftNotes(line),
          changes: [],
        };
      case "member.role":
        return {
          what:
            line.role && line.was
              ? line.person.kind === "member"
                ? t("actions.member.role", {
                    person: who(line.person),
                    role: roleName(line.role, line.roleName),
                    was: roleName(line.was, line.wasName),
                  })
                : t("actions.member.rolePlain", {
                    role: roleName(line.role, line.roleName),
                    was: roleName(line.was, line.wasName),
                  })
              : t("actions.member.roleNone"),
          notes: leftNotes(line),
          changes: [],
        };
      case "member.name":
        // Never the name, old or new: the reader sees who it is now.
        return plain(t("actions.member.name", { person: who(line.person) }));
      case "view_as.start":
        return plain(
          line.role
            ? t("actions.view_as.start", {
                role: roleName(line.role, line.roleName),
              })
            : t("actions.view_as.startPlain"),
        );
      case "view_as.end":
        return plain(t("actions.view_as.end"));
      case "swap.request":
        return plain(
          line.shift
            ? t("actions.swap.request", { shift: shiftWords(line.shift) })
            : t("actions.swap.requestPlain"),
        );
      case "swap.take":
        return plain(
          line.shift && line.from
            ? t("actions.swap.take", {
                from: who(line.from),
                shift: shiftWords(line.shift),
              })
            : t("actions.swap.takePlain"),
        );
      case "swap.cancel":
        return plain(
          line.shift
            ? t("actions.swap.cancel", { shift: shiftWords(line.shift) })
            : t("actions.swap.cancelPlain"),
        );
      case "swap.approve": {
        const people = {
          from: who(line.from),
          to: line.to ? who(line.to) : t("who.unknown"),
        };
        return plain(
          line.shift
            ? t("actions.swap.approveShift", {
                ...people,
                shift: shiftWords(line.shift),
              })
            : t("actions.swap.approve", people),
        );
      }
      case "swap.decline":
        return plain(
          line.shift
            ? t("actions.swap.declineShift", {
                from: who(line.from),
                shift: shiftWords(line.shift),
              })
            : t("actions.swap.decline", { from: who(line.from) }),
        );
      case "schedule.publish":
        return {
          // A week published once it had begun: changes during the week.
          what: t(
            line.running
              ? "actions.schedule.running"
              : "actions.schedule.publish",
            { first: String(line.first), week: shortDate(line.startsOn) },
          ),
          notes: [
            t("actions.schedule.shifts", { count: line.shifts }),
            ...(line.swapsRemoved > 0
              ? [
                  t("actions.schedule.swapsRemoved", {
                    count: line.swapsRemoved,
                  }),
                ]
              : []),
          ],
          changes: [],
        };
      case "departments.change":
        return {
          what: t("actions.departments.change"),
          notes: [
            ...(line.added.length > 0
              ? [
                  t("actions.departments.added", {
                    count: line.added.length,
                    names: names(line.added),
                  }),
                ]
              : []),
            ...(line.removed.length > 0
              ? [
                  t("actions.departments.removed", {
                    count: line.removed.length,
                    names: names(line.removed),
                  }),
                ]
              : []),
            ...line.renamed.map((rename) =>
              t("actions.departments.renamed", rename),
            ),
            ...(line.reordered ? [t("actions.departments.reordered")] : []),
          ],
          changes: [],
          href: departmentsOn ? paths.departments : undefined,
        };
      case "departments.members":
        return {
          what: line.department
            ? t("actions.departments.members", { department: line.department })
            : t("actions.departments.membersPlain"),
          notes: [
            ...(line.added.length > 0
              ? [
                  t("actions.departments.joined", {
                    count: line.added.length,
                    names: names(line.added.map(who)),
                  }),
                ]
              : []),
            ...(line.removed.length > 0
              ? [
                  t("actions.departments.left", {
                    count: line.removed.length,
                    names: names(line.removed.map(who)),
                  }),
                ]
              : []),
          ],
          changes: [],
          href: departmentsOn ? paths.departments : undefined,
        };
      case "lists.template.save":
        return plain(
          line.created
            ? t("actions.lists.templateCreate", { name: line.name })
            : t("actions.lists.templateSave", { name: line.name }),
        );
      case "lists.template.archive":
        return plain(t("actions.lists.templateArchive", { name: line.name }));
      case "lists.template.restore":
        return plain(t("actions.lists.templateRestore", { name: line.name }));
      case "lists.send":
        return plain(
          t("actions.lists.send", { name: line.name, to: sentTo(line.to) }),
        );
      case "lists.finish":
        return {
          what: line.late
            ? t("actions.lists.finishLate", { name: line.name })
            : t("actions.lists.finish", { name: line.name }),
          notes:
            line.leftOptional > 0
              ? [
                  t("actions.lists.leftOptional", {
                    count: line.leftOptional,
                  }),
                ]
              : [],
          changes: [],
        };
      case "lists.cancel":
        return plain(t("actions.lists.cancel", { name: line.name }));
      case "lists.pass":
        return {
          what: line.to
            ? t("actions.lists.pass", { name: line.name, to: line.to })
            : t("actions.lists.passPlain", { name: line.name }),
          notes: [
            ...(line.from
              ? [t("actions.lists.passedFrom", { from: line.from })]
              : []),
            ...(line.note ? [t("actions.lists.passNote")] : []),
          ],
          changes: [],
        };
      case "lists.late":
        return plain(t("actions.lists.late", { name: line.name }));
      case "lists.missed":
        return plain(t("actions.lists.missed", { name: line.name }));
      case "lists.out_of_range": {
        // The reading and its range as the list shows them, with a real
        // minus sign and the item's unit.
        const range = numberRange(line);
        return {
          what: t.rich("actions.lists.outOfRange", {
            ltr,
            name: line.name,
            label: line.label,
            reading: `${signed(line.reading)}${line.unit ? ` ${line.unit}` : ""}`,
          }),
          notes: range
            ? [
                t.rich(`actions.lists.range.${range.kind}`, {
                  ltr,
                  range: range.range,
                }),
              ]
            : [],
          changes: [],
        };
      }
      case "lists.receive":
        // "התקבל" (D2a): each item not as given, or that all came; items
        // it can't read say nothing.
        return {
          what: line.again
            ? t("actions.lists.receiveAgain", { name: line.name })
            : t("actions.lists.receive", { name: line.name }),
          notes:
            line.differences === null
              ? []
              : line.differences.length === 0
                ? [t("actions.lists.receiveAll")]
                : line.differences.map((item) =>
                    item.unit
                      ? t("actions.lists.receiveLineIn", {
                          label: item.label,
                          received: item.received,
                          given: item.given,
                          unit: item.unit,
                        })
                      : t("actions.lists.receiveLine", {
                          label: item.label,
                          received: item.received,
                          given: item.given,
                        }),
                  ),
          changes: [],
        };
      case "lists.reopen":
        return plain(
          t("actions.lists.reopen", {
            name: line.name,
            was: line.was ?? "other",
          }),
        );
      case "lists.fix": {
        // One item names it in the line, and each change by its field;
        // several name each item. A value from before and after, as hours
        // corrected show them; an answer, a comment or a photo only that it
        // changed, since the log keeps no text.
        const one = line.items.length === 1 ? line.items[0] : undefined;
        return {
          what: one
            ? t("actions.lists.fix", { name: line.name, label: one.label })
            : t("actions.lists.fixMany", {
                name: line.name,
                count: line.items.length,
              }),
          notes: [],
          changes: line.items.flatMap((item, index) =>
            fixChanges(item, `${index}`, one === undefined),
          ),
        };
      }
      case "role.permission": {
        const permission = line.permission;
        // A role the business named goes by its name (roles R11a).
        const role = line.named ? "named" : (line.role ?? "other");
        const name = line.named ?? "";
        const side = line.on ? "On" : "Off";
        switch (permission.kind) {
          case "edit":
          case "view":
            return plain(
              t(`actions.rolePermission.${permission.kind}${side}`, {
                role,
                name,
                area: isModuleArea(permission.area)
                  ? moduleName(permission.area)
                  : tAccess(`areas.${permission.area}`),
              }),
              paths.roles,
            );
          case "extra":
            return plain(
              t(`actions.rolePermission.extra${side}`, {
                role,
                name,
                extra: tAccess(`extras.${permission.extra}.phrase`),
              }),
              paths.roles,
            );
          case "other":
            return plain(
              t(`actions.rolePermission.other${side}`, { role, name }),
              paths.roles,
            );
        }
        break;
      }
      case "role.create":
        return plain(
          t("actions.role.create", {
            name: line.name,
            base: line.base ?? "other",
          }),
          paths.roles,
        );
      case "role.rename":
        return plain(
          t("actions.role.rename", { from: line.from, to: line.to }),
          paths.roles,
        );
      case "role.archive":
      case "role.restore":
        return plain(
          t(
            line.action === "role.archive"
              ? "actions.role.archive"
              : "actions.role.restore",
            { name: line.name },
          ),
          paths.roles,
        );
      case "permission.grant":
      case "permission.revoke": {
        const perm =
          line.perm === "clock.payroll"
            ? "payroll"
            : line.perm === "people.files"
              ? "files"
              : "other";
        const side = line.action === "permission.grant" ? "to" : "from";
        const whom =
          line.to.kind === "role"
            ? t(`actions.permission.${side}.role`, {
                role: line.to.role ?? "other",
              })
            : t(`actions.permission.${side}.person`, {
                person: who(line.to.person),
              });
        return plain(
          line.action === "permission.grant"
            ? t("actions.permission.grant", { perm, to: whom })
            : t("actions.permission.revoke", { perm, from: whom }),
          // Who sees the files gets its place on /manage/access with H6.
          perm === "files" ? undefined : paths.access,
        );
      }
      case "wage.set": {
        // The minimum of that day, as the log kept it: under it, it says so.
        const below = line.minimum !== null && line.agorot < line.minimum;
        return {
          what: t.rich("actions.wage.set", {
            ltr,
            person: who(line.person),
            amount: shekels(line.agorot),
            date: fullDate(line.from),
          }),
          notes: [
            ...(below && line.minimum !== null
              ? [
                  t.rich("actions.wage.belowMinimum", {
                    ltr,
                    minimum: shekels(line.minimum),
                  }),
                ]
              : []),
            ...(line.note ? [t("actions.wage.note", { note: line.note })] : []),
          ],
          changes:
            line.previous === null || line.previous === line.agorot
              ? []
              : [
                  {
                    key: "wage",
                    label: t("actions.wage.label"),
                    values: {
                      from: <span dir="ltr">{shekels(line.previous)}</span>,
                      to: <span dir="ltr">{shekels(line.agorot)}</span>,
                    },
                  },
                ],
          href: paths.pay,
        };
      }
      case "payroll.details":
        // Which fields, never their values: the log holds none.
        return plain(
          line.fields.length > 0
            ? t("actions.payroll.details", {
                person: who(line.person),
                fields: names(
                  line.fields.map((field) =>
                    t(`actions.payroll.fields.${field}`),
                  ),
                ),
              })
            : t("actions.payroll.detailsPlain", { person: who(line.person) }),
          paths.pay,
        );
      case "payroll.period": {
        const person = who(line.person);
        const what = line.added
          ? t("actions.payroll.periodAdded", { person })
          : line.fields.length > 0
            ? t("actions.payroll.periodChanged", {
                person,
                fields: names(
                  line.fields.map((field) =>
                    t(`actions.payroll.periodFields.${field}`),
                  ),
                ),
              })
            : t("actions.payroll.periodConfirmed", { person });
        return {
          what,
          notes:
            line.confirmed && line.fields.length > 0
              ? [t("actions.payroll.wasJoined")]
              : [],
          changes: [],
          href: paths.pay,
        };
      }
      case "payroll.export":
        // The month and how much it held: the file itself is kept nowhere.
        return {
          what: t("actions.payroll.export", {
            month: format.dateTime(new Date(`${line.month}-15T12:00:00Z`), {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }),
          }),
          notes:
            line.people !== null && line.shifts !== null
              ? [
                  t("actions.payroll.exportCounts", {
                    people: line.people,
                    shifts: line.shifts,
                  }),
                ]
              : [],
          changes: [],
          href: paths.pay ? `${paths.pay}?month=${line.month}` : undefined,
        };
      case "payroll.close":
      case "payroll.reopen": {
        // A month closed for payroll, or reopened with its reason (P9).
        const month = format.dateTime(new Date(`${line.month}-15T12:00:00Z`), {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        });
        return {
          what:
            line.action === "payroll.close"
              ? t("actions.payroll.close", { month })
              : t("actions.payroll.reopen", { month }),
          notes:
            line.action === "payroll.reopen" && line.reason
              ? [t("actions.payroll.reopenReason", { reason: line.reason })]
              : [],
          changes: [],
          href: paths.pay ? `${paths.pay}?month=${line.month}` : undefined,
        };
      }
      case "chat.remove":
      case "chat.restore": {
        // Management took someone's message out of a group, or put it back
        // (chat C1): whose, and where, never what it said.
        const group =
          line.group.kind === "team"
            ? t("actions.chat.group.team")
            : line.group.name
              ? t("actions.chat.group.department", { name: line.group.name })
              : t("actions.chat.group.departmentUnknown");
        return plain(
          line.action === "chat.remove"
            ? t("actions.chat.remove", { author: who(line.author), group })
            : t("actions.chat.restore", { author: who(line.author), group }),
        );
      }
      // Documents (chat C6), read by the office alone: who sent one and to
      // how many, whose was opened, a file removed with its reason's code and
      // put back. Never a category, title, note or file's name: the rows hold
      // ids and codes only.
      case "document.send":
        return plain(
          line.direction === "from_person"
            ? t("actions.document.sendToBusiness")
            : t("actions.document.sendToPeople", { count: line.recipients }),
        );
      case "document.open":
        return plain(
          line.person
            ? t("actions.document.open", { person: who(line.person) })
            : t("actions.document.openToPeople"),
        );
      case "document.remove":
        return {
          what: t("actions.document.remove"),
          notes: line.reason
            ? [
                t("actions.document.reason", {
                  reason: tDocuments(`reasons.${line.reason}`),
                }),
              ]
            : [],
          changes: [],
        };
      case "document.restore":
        return plain(t("actions.document.restore"));
      // The hiring file (profile H4), read by holders of people.files alone:
      // which parts changed or were viewed, why a view was refused, a year's
      // 101, never a value, a hint or a digit of one. Their screens come with
      // H5 and H6, so no line leads anywhere yet.
      case "employee.details":
        return plain(
          line.fields.length > 0
            ? t("actions.employee.details", {
                person: who(line.person),
                fields: names(
                  line.fields.map((field) =>
                    t(`actions.employee.fields.${field}`),
                  ),
                ),
              })
            : t("actions.employee.detailsPlain", { person: who(line.person) }),
        );
      case "employee.view":
        return plain(
          line.fields.length > 0
            ? t("actions.employee.view", {
                person: who(line.person),
                fields: names(
                  line.fields.map((field) =>
                    t(`actions.employee.viewFields.${field}`),
                  ),
                ),
              })
            : t("actions.employee.viewPlain", { person: who(line.person) }),
        );
      case "employee.view_denied":
        return plain(
          line.person
            ? t("actions.employee.viewDenied", {
                person: who(line.person),
                reason: line.reason ?? "other",
              })
            : t("actions.employee.viewDeniedPlain", {
                reason: line.reason ?? "other",
              }),
        );
      case "employee.submit":
        return plain(
          t("actions.employee.submit", { person: who(line.person) }),
        );
      case "employee.bank_ack":
        return plain(
          t("actions.employee.bankAck", { person: who(line.person) }),
        );
      case "employee.bank_disputed":
        return plain(
          t("actions.employee.bankDisputed", { person: who(line.person) }),
        );
      case "employee.tax_year":
        return plain(
          t("actions.employee.taxYear", {
            person: who(line.person),
            // As written, never grouped ("2,026").
            year: String(line.year),
            status: line.status,
          }),
        );
      case "employee.pay_terms":
        return plain(
          t("actions.employee.payTerms", { person: who(line.person) }),
        );
      case "employee.payslip_employer":
        return plain(t("actions.employee.payslipEmployer"));
      case "employee.tax_form":
        return plain(
          t("actions.employee.taxForm", {
            person: who(line.person),
            year: String(line.year),
            cleared: line.cleared ? "yes" : "no",
          }),
        );
      case "employee.ack":
        return plain(t("actions.employee.ack"));
      case "employee.direct":
        return plain(
          line.groups.length > 0
            ? t("actions.employee.direct", {
                person: who(line.person),
                groups: names(
                  line.groups.map((group) =>
                    t(`actions.employee.groups.${group}`),
                  ),
                ),
              })
            : t("actions.employee.directCleared", { person: who(line.person) }),
        );
      case "employee.export":
        return {
          what: t("actions.employee.export", {
            people: line.people,
            recipient: line.recipient,
          }),
          notes:
            line.held > 0
              ? [t("actions.employee.exportHeld", { held: line.held })]
              : [],
          changes: [],
        };
      case "member.emergency":
        // Never who the contact is: the row holds the person only.
        return plain(
          t("actions.member.emergency", { person: who(line.person) }),
        );
      // The menu (waiter mode P1): an item added or saved, with its price
      // and each option's price before and after in LTR spans, what else
      // changed, an item removed or back, an import's counts, and the
      // categories or places saved whole. Each leads to its screen while
      // taking orders is on (P2).
      case "menu.item.save": {
        const price = line.price;
        const amount = (agorot: number) => (
          <span dir="ltr">{shekels(agorot)}</span>
        );
        return {
          what: line.created
            ? t("actions.menu.itemCreate", { name: line.name })
            : t("actions.menu.itemSave", { name: line.name }),
          notes:
            line.fields.length > 0
              ? [
                  t("actions.menu.changed", {
                    fields: names(
                      line.fields.map((field) =>
                        t(`actions.menu.fields.${field}`),
                      ),
                    ),
                  }),
                ]
              : [],
          changes: [
            ...(price
              ? [
                  {
                    key: "price",
                    label: t("actions.menu.price"),
                    values:
                      price.before === null
                        ? { to: amount(price.after) }
                        : {
                            from: amount(price.before),
                            to: amount(price.after),
                          },
                  },
                ]
              : []),
            ...line.options.map((move, index) => ({
              key: `option:${index}`,
              label: t("actions.menu.option", {
                group: move.group,
                option: move.option,
              }),
              values:
                move.after === null
                  ? {
                      ...(move.before === null
                        ? {}
                        : { from: amount(move.before) }),
                      to: t("actions.menu.optionRemoved"),
                    }
                  : move.before === null
                    ? { to: amount(move.after) }
                    : { from: amount(move.before), to: amount(move.after) },
            })),
          ],
          href: paths.menu?.items,
        };
      }
      case "menu.item.archive":
        return plain(
          t("actions.menu.itemArchive", { name: line.name }),
          paths.menu?.items,
        );
      case "menu.item.restore":
        return plain(
          t("actions.menu.itemRestore", { name: line.name }),
          paths.menu?.items,
        );
      case "menu.import":
        return {
          what: t("actions.menu.import", { count: line.items }),
          notes:
            line.categories > 0
              ? [
                  t("actions.menu.importCategories", {
                    count: line.categories,
                  }),
                ]
              : [],
          changes: [],
          href: paths.menu?.items,
        };
      case "menu.categories":
      case "menu.places": {
        const kind =
          line.action === "menu.categories" ? "categories" : "places";
        return {
          what: t(`actions.menu.${kind}.title`),
          notes: (["added", "archived", "restored", "changed"] as const)
            .filter((count) => line[count] > 0)
            .map((count) =>
              t(`actions.menu.${kind}.${count}`, { count: line[count] }),
            ),
          changes: [],
          href: paths.menu?.[kind],
        };
      }
      // The orders (waiter mode P3): a line fixed, with where it was, its
      // quantity and unit price in an LTR span (never a total), its choices,
      // its department after a separator, why, who sent it, and, for a
      // cancel, where its ticket was; a cancelled order with each line it
      // took with it.
      case "order.line.take_back":
      case "order.line.cancel":
      case "order.line.restore":
      case "order.line.comp":
      case "order.line.uncomp": {
        const headline = {
          "order.line.take_back": "takeBack",
          "order.line.cancel": "cancel",
          "order.line.restore": "restore",
          "order.line.comp": "comp",
          "order.line.uncomp": "uncomp",
        } as const;
        const reason = line.reason
          ? line.action === "order.line.comp"
            ? t(`actions.order.compReasons.${line.reason as CompReason}`)
            : t(`actions.order.reasons.${line.reason as LineCancelReason}`)
          : null;
        const wasAt = {
          held: "wasHeld",
          new: null,
          ready: "wasReady",
          served: "wasServed",
        } as const;
        const ticket =
          line.action === "order.line.cancel" && line.ticket
            ? wasAt[line.ticket]
            : null;
        return {
          what: t(`actions.order.${headline[line.action]}`, {
            name: line.name,
          }),
          notes: [
            ...(line.where ? [orderWhere(line.where)] : []),
            t.rich("actions.order.quantity", {
              ltr,
              quantity: line.quantity,
              price: shekels(line.unitAgorot),
            }),
            ...(line.choices.length > 0
              ? [t("actions.order.choices", { choices: names(line.choices) })]
              : []),
            ...(line.department
              ? [
                  t("actions.order.department", {
                    department: line.department,
                  }),
                ]
              : []),
            ...(reason ? [t("actions.order.reason", { reason })] : []),
            ...(line.sender
              ? [t("actions.order.sender", { person: who(line.sender) })]
              : []),
            ...(ticket ? [t(`actions.order.${ticket}`)] : []),
          ],
          changes: [],
        };
      }
      case "order.cancel":
        return {
          what: line.where
            ? t("actions.order.cancelOrder", { where: orderWhere(line.where) })
            : t("actions.order.cancelOrderSomewhere"),
          notes: [
            ...(line.reason
              ? [
                  t("actions.order.reason", {
                    reason: t(`actions.order.reasons.${line.reason}`),
                  }),
                ]
              : []),
            ...line.lines.map((one) =>
              t.rich("actions.order.line", {
                ltr,
                name: one.name,
                quantity: one.quantity,
                price: shekels(one.unitAgorot),
              }),
            ),
          ],
          changes: [],
        };
      // The register (R1): sums, never a customer's name.
      case "register.sale.cancel":
        return {
          what: t("actions.register.saleCancel"),
          notes: [
            t("actions.register.sum", { sum: shekels(line.totalAgorot) }),
          ],
          changes: [],
        };
      case "register.payment.cancel":
        return {
          what: t("actions.register.paymentCancel"),
          notes: [
            t("actions.register.sum", { sum: shekels(line.amountAgorot) }),
            t("actions.register.method", { method: line.method }),
          ],
          changes: [],
        };
      case "register.sale.reduce":
        return {
          what: t("actions.register.saleReduce"),
          notes: [
            t("actions.register.reduced", {
              was: shekels(line.wasAgorot),
              now: shekels(line.totalAgorot),
            }),
          ],
          changes: [],
        };
      case "register.refund":
        return {
          what: t("actions.register.refund", { number: line.number }),
          notes: [
            t("actions.register.sum", { sum: shekels(line.totalAgorot) }),
            t("actions.register.day", { day: dayName(line.day) }),
            ...(line.reason
              ? [t("actions.register.reason", { reason: line.reason })]
              : []),
          ],
          changes: [],
        };
      case "register.day.close":
        return {
          what: t("actions.register.dayClose"),
          notes: [
            t("actions.register.day", { day: dayName(line.day) }),
            t("actions.register.counted", {
              counted: shekels(line.countedAgorot),
              expected: shekels(line.expectedAgorot),
            }),
          ],
          changes: [],
        };
      case "register.day.opening":
        return {
          what: t("actions.register.dayOpening"),
          notes: [
            t("actions.register.day", { day: dayName(line.day) }),
            line.openingAgorot === line.previousAgorot
              ? t("actions.register.sum", { sum: shekels(line.openingAgorot) })
              : t("actions.register.reduced", {
                  was: shekels(line.previousAgorot),
                  now: shekels(line.openingAgorot),
                }),
          ],
          changes: [],
        };
      case "register.day.reopen":
        return {
          what: t("actions.register.dayReopen"),
          notes: [t("actions.register.day", { day: dayName(line.day) })],
          changes: [],
        };
      // The kitchen's screens and the till (waiter mode P8a), listed and
      // stopped on the prep screen.
      case "order.station.add":
        return plain(
          line.shows === "till"
            ? t("actions.order.stationAddTill", { name: line.name })
            : line.every
              ? t("actions.order.stationAdd", {
                  name: line.name,
                  department: t("actions.order.allDepartments"),
                })
              : line.department
                ? t("actions.order.stationAdd", {
                    name: line.name,
                    department: line.department,
                  })
                : t("actions.order.stationAddPlain", { name: line.name }),
        );
      case "order.station.stop":
        return plain(
          line.name
            ? t("actions.order.stationStop", { name: line.name })
            : t("actions.order.stationStopPlain"),
        );
      case "order.station.restart":
        return plain(
          line.name
            ? t("actions.order.stationRestart", { name: line.name })
            : t("actions.order.stationRestartPlain"),
        );
      case "other":
        return plain(t("actions.other"));
      default: {
        // A new kind of line needs its words here: typecheck says so.
        const unhandled: never = line;
        return unhandled;
      }
    }
  }

  /** One change on one line: what it is now, and what it was when that's known. */
  const changeLine = ({ label, values }: Change) =>
    !values
      ? label
      : values.from === undefined
        ? t.rich("changeTo", { label, to: () => values.to })
        : t.rich("change", {
            label,
            to: () => values.to,
            from: () => values.from,
          });

  /** Where the note about the punches leads, for whoever opens it. */
  const clockTeam = clockOn ? paths.clockTeam : undefined;

  const lines = days.map((day) => ({
    ...day,
    title:
      day.relative === "today"
        ? t("today")
        : day.relative === "yesterday"
          ? t("yesterday")
          : dayName(day.date),
    rows: day.entries.map((entry) => ({
      entry,
      time: timeIn(new Date(entry.at), timeZone),
      ...describe(entry),
    })),
  }));

  return (
    <PageBody className={pageGlowClass}>
      <PageHeader
        back={{ href: paths.manage, label: tManage("title") }}
        title={t("title")}
        subtitle={everyArea ? t("subtitle") : t("subtitleAreas")}
      />

      {clockTeam && lines.length > 0 ? (
        <p className="px-1 text-ink-2 text-sm md:max-w-2xl">
          {t.rich("clockNote", {
            link: (chunks) => (
              <Link
                href={clockTeam}
                className="font-medium text-ink underline underline-offset-2"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      ) : null}

      {lines.length === 0 ? (
        older !== null ? (
          // Everything on these pages went back to what it was.
          <p className="px-1 text-ink-2 md:max-w-2xl">{t("quiet")}</p>
        ) : earlier ? (
          <EmptyState
            headingLevel="h2"
            icon={<History />}
            title={t("noOlder.title")}
            body={t("noOlder.body")}
          >
            <Button asChild variant="secondary">
              <Link href={paths.self}>{t("noOlder.action")}</Link>
            </Button>
          </EmptyState>
        ) : (
          <EmptyState
            headingLevel="h2"
            icon={<History />}
            title={t("empty.title")}
            body={everyArea ? t("empty.body") : t("empty.bodyAreas")}
          >
            <Button asChild variant="secondary">
              <Link href={paths.manage}>{t("empty.action")}</Link>
            </Button>
          </EmptyState>
        )
      ) : (
        <div className="flex flex-col gap-8">
          {lines.map((day) => (
            <PageSection key={day.date} title={day.title}>
              <ListGroup className="md:max-w-2xl xl:hidden">
                {day.rows.map((row) => {
                  const content = {
                    leading: <ActorAvatar actor={row.entry.actor} />,
                    title: who(row.entry.actor),
                    subtitle: (
                      <RowLines
                        what={row.what}
                        more={[...row.notes, ...row.changes.map(changeLine)]}
                      />
                    ),
                    trailing: (
                      <span
                        dir="ltr"
                        className="text-ink-2 text-sm tabular-nums"
                      >
                        {row.time}
                      </span>
                    ),
                  };
                  return row.href ? (
                    <ListRow key={row.entry.id} href={row.href} {...content} />
                  ) : (
                    <ListRow key={row.entry.id} {...content} />
                  );
                })}
              </ListGroup>

              <div className="hidden overflow-hidden rounded-card bg-surface shadow-card xl:block">
                <table className="w-full border-collapse">
                  <caption className="sr-only">
                    {t("caption", { day: dayName(day.date) })}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className={cn(th, "w-24")}>
                        {t("columns.time")}
                      </th>
                      <th scope="col" className={th}>
                        {t("columns.who")}
                      </th>
                      <th scope="col" className={th}>
                        {t("columns.what")}
                      </th>
                      <th scope="col" className={th}>
                        {t("columns.before")}
                      </th>
                      <th scope="col" className={th}>
                        {t("columns.after")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.rows.map((row) => (
                      <tr key={row.entry.id}>
                        <td className={cn(td, "text-ink-2 tabular-nums")}>
                          <span dir="ltr">{row.time}</span>
                        </td>
                        <th
                          scope="row"
                          className={cn(td, "text-start font-medium")}
                        >
                          <span className="flex items-center gap-3">
                            <ActorAvatar actor={row.entry.actor} />
                            <span>{who(row.entry.actor)}</span>
                          </span>
                        </th>
                        <td className={td}>
                          <span className="flex flex-col gap-0.5">
                            {row.href ? (
                              <Link
                                href={row.href}
                                className="flex min-h-11 items-center rounded-control font-medium text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                {row.what}
                              </Link>
                            ) : (
                              <span className="text-ink">{row.what}</span>
                            )}
                            {row.notes.map((note, index) => (
                              <span
                                // biome-ignore lint/suspicious/noArrayIndexKey: a line's notes have no ids and never move
                                key={index}
                                className="text-ink-2 text-sm"
                              >
                                {note}
                              </span>
                            ))}
                          </span>
                        </td>
                        <td className={cn(td, "text-ink-2")}>
                          <ChangeCells changes={row.changes} side="from" />
                        </td>
                        <td className={td}>
                          <ChangeCells changes={row.changes} side="to" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PageSection>
          ))}
        </div>
      )}

      {older !== null || earlier ? (
        <nav
          aria-label={t("older")}
          className="flex flex-col gap-2 md:max-w-2xl md:flex-row"
        >
          {older !== null ? (
            <Button asChild variant="secondary">
              <Link href={`${paths.self}?before=${older}`}>{t("older")}</Link>
            </Button>
          ) : null}
          {earlier && lines.length > 0 ? (
            <Button asChild variant="ghost">
              <Link href={paths.self}>{t("newest")}</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </PageBody>
  );
}

/** What happened, then a line for each detail of it. */
function RowLines({ what, more }: { what: ReactNode; more: ReactNode[] }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-ink">{what}</span>
      {more.map((text, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a line's details have no ids and never move
        <span key={index}>{text}</span>
      ))}
    </span>
  );
}

/** One side of each change, a line apiece, in the table's before or after column. */
function ChangeCells({
  changes,
  side,
}: {
  changes: Change[];
  side: "from" | "to";
}) {
  if (changes.length === 0) return null;
  return (
    <span className="flex flex-col gap-0.5">
      {changes.map(({ key, label, values }) =>
        !values ? (
          side === "to" ? (
            <span key={key}>{label}</span>
          ) : null
        ) : (
          <span key={key}>
            <span className="text-ink-2">{label}: </span>
            {side === "to" ? values.to : (values.from ?? "—")}
          </span>
        ),
      )}
    </span>
  );
}
