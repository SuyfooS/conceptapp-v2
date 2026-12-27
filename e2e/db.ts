import { createHash, randomBytes, randomUUID } from "node:crypto";
import { type TestInfo, test } from "@playwright/test";
import { sql } from "./pg";

export type OpenedBusiness = {
  name: string;
  accent: string;
  templateKey: string | null;
  modules: number;
  audited: number;
  /** Scheduling's stored `closedOnShabbat`; null when nothing set it. */
  closedOnShabbat: boolean | null;
  /** Its settings changes in the audit log (`module.settings`). */
  settingsAudited: number;
};

/** A business the wizard opened, as the database has it. */
export async function businessBySlug(
  slug: string,
): Promise<OpenedBusiness | null> {
  const rows = await sql<OpenedBusiness[]>`
    select b.name, b.accent, b.template_key as "templateKey",
      (select count(*)::int from public.business_modules m
        where m.business_id = b.id) as modules,
      (select count(*)::int from public.audit_log a
        where a.business_id = b.id and a.action = 'business.create') as audited,
      (select m.settings -> 'closedOnShabbat' from public.business_modules m
        where m.business_id = b.id and m.module_key = 'scheduling')
        as "closedOnShabbat",
      (select count(*)::int from public.audit_log a
        where a.business_id = b.id and a.action = 'module.settings')
        as "settingsAudited"
    from public.businesses b where b.slug = ${slug}`;
  return rows[0] ?? null;
}

export type OpenInvite = { name: string | null; phone: string; role: string };

/** The open invites of a business, by phone number. */
export async function invitesBySlug(slug: string): Promise<OpenInvite[]> {
  return await sql<OpenInvite[]>`
    select i.full_name as name, i.phone, i.role::text as role
    from public.invites i join public.businesses b on b.id = i.business_id
    where b.slug = ${slug} and i.claimed_at is null
    order by i.phone`;
}

const DEMO_RESTAURANT = "00000000-0000-4000-b000-000000000001";

/**
 * An open invite to the demo restaurant whose link nobody holds: written
 * straight into the table, so it reads as one that got a link
 * (`link_pending` false), open or, with `expiresInDays` below 0, run out.
 * The wizard's own invites, which no link was made for, are pending since
 * 20261128000200_invite_links_pending.sql: team-pending-links.spec.ts makes
 * those through `public.create_business`. Clears an earlier run's invite
 * and membership for the number first, so the spec can run again on the
 * same local database.
 */
export async function inviteToDemo(invite: {
  name: string;
  phone: string;
  role: "owner" | "manager" | "worker";
  /** Days until it expires; negative for one that already has. */
  expiresInDays?: number;
}): Promise<void> {
  await forgetDemoJoin(invite.phone);
  await sql`insert into public.invites
      (business_id, phone, role, full_name, token_hash, expires_at)
    values (${DEMO_RESTAURANT}, ${invite.phone}, ${invite.role},
      ${invite.name}, md5(random()::text) || md5(random()::text),
      now() + make_interval(days => ${invite.expiresInDays ?? 14}))`;
}

/**
 * An open invite to the demo restaurant with a link of its own (H5b): its
 * token, as /join/<token> takes it, the database keeping its SHA-256 as
 * `hashInviteToken` does. Clears an earlier run's join first, as
 * `inviteToDemo` does.
 */
export async function inviteToDemoLink(invite: {
  name: string;
  phone: string;
  role: "manager" | "worker";
}): Promise<string> {
  await forgetDemoJoin(invite.phone);
  const token = randomBytes(32).toString("base64url");
  await sql`insert into public.invites
      (business_id, phone, role, full_name, token_hash, expires_at)
    values (${DEMO_RESTAURANT}, ${invite.phone}, ${invite.role},
      ${invite.name}, ${createHash("sha256").update(token, "utf8").digest("hex")},
      now() + interval '14 days')`;
  return token;
}

/**
 * The number's invite to the demo restaurant and its place there, gone with
 * what the place keeps, so a spec that joins can run again on the same local
 * database.
 */
export async function forgetDemoJoin(phone: string): Promise<void> {
  await sql`delete from public.invites
    where business_id = ${DEMO_RESTAURANT} and phone = ${phone}`;
  // A wage, payroll details and employment periods are kept
  // (20261110000500_hourly_wages.sql, 20261110000600_payroll_details.sql) and
  // hold their membership: only a purge that names the business deletes them,
  // for this transaction, and they go first.
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.member_wages w using public.profiles p
      where w.business_id = ${DEMO_RESTAURANT} and w.user_id = p.id
        and p.phone = ${phone}`;
    await tx`delete from public.member_payroll_details d using public.profiles p
      where d.business_id = ${DEMO_RESTAURANT} and d.user_id = p.id
        and p.phone = ${phone}`;
    await tx`delete from public.employment_periods e using public.profiles p
      where e.business_id = ${DEMO_RESTAURANT} and e.user_id = p.id
        and p.phone = ${phone}`;
    await tx`delete from public.memberships m using public.profiles p
      where m.business_id = ${DEMO_RESTAURANT} and m.user_id = p.id
        and p.phone = ${phone}`;
  });
}

/**
 * The demo restaurant's unclaimed invite to this number: its role, whether
 * it is still open, and whether someone on the ConceptApp team sent it.
 */
export async function demoInvite(phone: string): Promise<{
  role: string;
  open: boolean;
  byTeam: boolean;
} | null> {
  const rows = await sql<{ role: string; open: boolean; byTeam: boolean }[]>`
    select i.role::text as role, i.expires_at > now() as open,
      exists (select 1 from public.platform_staff s
        where s.user_id = i.invited_by) as "byTeam"
    from public.invites i
    where i.business_id = ${DEMO_RESTAURANT} and i.phone = ${phone}
      and i.claimed_at is null`;
  return rows[0] ?? null;
}

/**
 * The id of the number's invite to the demo restaurant, not yet claimed, or
 * null: what the console's page keys its row by and makes its link with.
 */
export async function demoInviteId(phone: string): Promise<string | null> {
  const rows = await sql<{ id: string }[]>`
    select i.id::text as id from public.invites i
    where i.business_id = ${DEMO_RESTAURANT} and i.phone = ${phone}
      and i.claimed_at is null`;
  return rows[0]?.id ?? null;
}

/** The person's role in the demo restaurant, or null when not a member. */
export async function demoRole(phone: string): Promise<string | null> {
  const rows = await sql<{ role: string }[]>`
    select m.role::text as role from public.memberships m
    join public.profiles p on p.id = m.user_id
    where m.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}
      and m.active`;
  return rows[0]?.role ?? null;
}

/** Remove the demo restaurant's invites to these numbers. */
export async function removeDemoInvites(phones: string[]): Promise<void> {
  await sql`delete from public.invites
    where business_id = ${DEMO_RESTAURANT} and phone in ${sql(phones)}`;
}

/** How many `view_as.start` and `view_as.end` entries the person has. */
export async function viewAudit(
  phone: string,
): Promise<{ start: number; end: number }> {
  const rows = await sql<{ start: number; end: number }[]>`
    select
      count(*) filter (where a.action = 'view_as.start')::int as start,
      count(*) filter (where a.action = 'view_as.end')::int as end
    from public.audit_log a join public.profiles p on p.id = a.actor_id
    where p.phone = ${phone}`;
  return rows[0] ?? { start: 0, end: 0 };
}

/**
 * The name of the role a business named that the person's newest
 * `view_as.start` was as (the roles plan's R11c), or null for a built-in
 * role or none.
 */
export async function lastViewedRoleName(
  phone: string,
): Promise<string | null> {
  const [row] = await sql<{ name: string | null }[]>`
    select a.details ->> 'role_name' as name
    from public.audit_log a join public.profiles p on p.id = a.actor_id
    where p.phone = ${phone} and a.action = 'view_as.start'
    order by a.created_at desc, a.id desc
    limit 1`;
  return row?.name ?? null;
}

/**
 * End the person's open view session, so a failed spec never leaves the
 * console's platform admin inside a business for the specs after it.
 */
export async function endViewSessions(phone: string): Promise<void> {
  await sql`update public.view_sessions v set ended_at = now()
    from public.profiles p
    where p.id = v.staff_id and p.phone = ${phone} and v.ended_at is null`;
}

/** Remove everything the person sent as availability to the demo restaurant. */
export async function clearAvailability(phone: string): Promise<void> {
  await sql`delete from public.availability_submissions s
    using public.profiles p
    where s.business_id = ${DEMO_RESTAURANT} and s.user_id = p.id
      and p.phone = ${phone}`;
}

/**
 * A person starts with nothing on the clock. Hours are kept
 * (20261110000100_hours_kept.sql): only a purge that names the business may
 * delete them, for this transaction, and an entry's breaks go first. Never the
 * whole purge, which would take every person's hours and the restaurant's log
 * from under the specs running beside this one.
 */
export async function clearTimeEntries(phone: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.time_breaks b
      using public.profiles p
      where b.business_id = ${DEMO_RESTAURANT} and b.user_id = p.id
        and p.phone = ${phone}`;
    await tx`delete from public.time_entries e
      using public.profiles p
      where e.business_id = ${DEMO_RESTAURANT} and e.user_id = p.id
        and p.phone = ${phone}`;
  });
}

/** The database's own clock now: what a test writes after it is newer. */
export async function databaseNow(): Promise<Date> {
  const [row] = await sql<{ now: Date }[]>`select now() as now`;
  if (!row) throw new Error("the database said no time");
  return row.now;
}

/**
 * Only the hours a test wrote at the demo restaurant (entries written since
 * `since`, with their breaks), as `clearTimeEntries` deletes them: the seeded
 * month of someone no clock spec clears (Yoav's usual days and his night,
 * supabase/seed.sql) stays for the payroll specs that run after.
 */
export async function clearTimeEntriesSince(
  phone: string,
  since: Date,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.time_breaks b
      using public.time_entries e, public.profiles p
      where b.entry_id = e.id and e.business_id = ${DEMO_RESTAURANT}
        and e.user_id = p.id and p.phone = ${phone}
        and e.created_at >= ${since}::timestamptz`;
    await tx`delete from public.time_entries e
      using public.profiles p
      where e.business_id = ${DEMO_RESTAURANT} and e.user_id = p.id
        and p.phone = ${phone} and e.created_at >= ${since}::timestamptz`;
  });
}

/**
 * A shift already worked, at 06:00 UTC: on the 1st of this month, or the 10th
 * of an earlier one (or its `day`, for a second one in the month). Returns its
 * id.
 */
export async function addDemoShift(
  phone: string,
  shift: {
    monthsAgo: number;
    minutes: number;
    unpaidBreak: number;
    day?: number;
  },
): Promise<string> {
  // The month as the business counts it, which is not always UTC's.
  const [year = 0, month = 1] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  const day = shift.day ?? (shift.monthsAgo === 0 ? 1 : 10);
  const start = new Date(Date.UTC(year, month - 1 - shift.monthsAgo, day, 6));
  const end = new Date(start.getTime() + shift.minutes * 60_000);
  const [entry] = await sql<{ id: string; user_id: string }[]>`
    insert into public.time_entries (business_id, user_id, clock_in, clock_out)
    select ${DEMO_RESTAURANT}::uuid, p.id, ${start}::timestamptz, ${end}::timestamptz
    from public.profiles p where p.phone = ${phone}
    returning id, user_id`;
  if (!entry) throw new Error(`no profile for ${phone}`);
  if (shift.unpaidBreak > 0) {
    const breakEnd = new Date(
      start.getTime() + (10 + shift.unpaidBreak) * 60_000,
    );
    await sql`
      insert into public.time_breaks
        (entry_id, business_id, user_id, started_at, ended_at, unpaid)
      values (${entry.id}, ${DEMO_RESTAURANT}, ${entry.user_id},
        ${new Date(start.getTime() + 10 * 60_000)}, ${breakEnd}, true)`;
  }
  return entry.id;
}

/**
 * Takes away one shift a test added at the demo restaurant, with its breaks,
 * under the purge that names the business, as `clearTimeEntries` does: the
 * person's other hours stay.
 */
export async function removeDemoShift(entryId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.time_breaks
      where business_id = ${DEMO_RESTAURANT} and entry_id = ${entryId}`;
    await tx`delete from public.time_entries
      where business_id = ${DEMO_RESTAURANT} and id = ${entryId}`;
  });
}

/** The demo restaurant's manager, Shiran, who cancels and fixes hours below. */
const DEMO_MANAGER = "00000000-0000-4000-a000-000000000002";

/**
 * Cancels a shift as the demo restaurant's manager, with why, through the
 * database function the person's page calls (public.cancel_time_entry,
 * 20261117000200_cancelled_shifts.sql), so the log has its row. Returns when
 * the database cancelled it.
 */
export async function cancelDemoShift(
  entryId: string,
  reason: string,
): Promise<Date> {
  await sql`select public.cancel_time_entry(${DEMO_MANAGER}::uuid,
    ${entryId}::uuid, ${reason})`;
  const [row] = await sql<{ at: Date | null }[]>`
    select cancelled_at as at from public.time_entries where id = ${entryId}`;
  if (!row?.at) throw new Error(`entry ${entryId} was not cancelled`);
  return row.at;
}

/**
 * Removes the person's one live break at the demo restaurant as its manager,
 * with why, through public.remove_time_break
 * (20261117000300_break_edits.sql), so the log has its row.
 */
export async function removeDemoBreak(
  phone: string,
  reason: string,
): Promise<void> {
  const breaks = await sql<{ id: string }[]>`
    select b.id from public.time_breaks b
    join public.time_entries e on e.id = b.entry_id
    join public.profiles p on p.id = b.user_id
    where b.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}
      and b.removed_at is null and e.cancelled_at is null`;
  const [only] = breaks;
  if (!only || breaks.length > 1) {
    throw new Error(`${phone} has ${breaks.length} live breaks, not one`);
  }
  await sql`select public.remove_time_break(${DEMO_MANAGER}::uuid,
    ${only.id}::uuid, ${reason})`;
}

/**
 * The person's open shift at the demo restaurant goes on an unpaid break
 * `minutesAgo` minutes ago, still running, as if they had pressed it.
 */
export async function startDemoBreak(
  phone: string,
  minutesAgo: number,
): Promise<void> {
  const rows = await sql`
    insert into public.time_breaks
      (entry_id, business_id, user_id, started_at, unpaid)
    select e.id, e.business_id, e.user_id,
      ${new Date(Date.now() - minutesAgo * 60_000)}::timestamptz, true
    from public.time_entries e
    join public.profiles p on p.id = e.user_id
    where e.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}
      and e.clock_out is null and e.cancelled_at is null
    returning id`;
  if (rows.length !== 1) throw new Error(`${phone} has no open shift`);
}

/**
 * How many shifts the demo restaurant's newest file for payroll of `month`
 * listed, as its log row says (`payroll.export`), or null before any.
 */
export async function demoLastFileShifts(
  month: string,
): Promise<number | null> {
  const [row] = await sql<{ shifts: number | null }[]>`
    select (details ->> 'shifts')::int as shifts from public.audit_log
    where business_id = ${DEMO_RESTAURANT} and action = 'payroll.export'
      and details ->> 'month' = ${month}
    order by id desc
    limit 1`;
  return row?.shifts ?? null;
}

/**
 * Someone who clocked in some hours ago and is still on the clock, by default
 * with no proof, as before codes; `inProof: "none"` as if without a code.
 */
export async function addOpenDemoEntry(
  phone: string,
  hoursAgo: number,
  inProof: "none" | "typed" | null = null,
): Promise<void> {
  await sql`
    insert into public.time_entries (business_id, user_id, clock_in, in_proof)
    select ${DEMO_RESTAURANT}::uuid, p.id,
      ${new Date(Date.now() - hoursAgo * 3_600_000)}::timestamptz, ${inProof}
    from public.profiles p where p.phone = ${phone}`;
}

/** Whether the demo restaurant asks for the clock's code to clock in and out. */
export async function setDemoRequirePunchCode(on: boolean): Promise<void> {
  await sql`
    update public.business_modules
    set settings = settings || ${sql.json({ requirePunchCode: on })}::jsonb
    where business_id = ${DEMO_RESTAURANT} and module_key = 'time_clock'`;
}

/** No live codes at the demo restaurant, and nobody's typing blocked. */
export async function clearPunchState(): Promise<void> {
  await sql`delete from public.punch_codes
    where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from private.punch_attempts
    where business_id = ${DEMO_RESTAURANT}`;
}

/**
 * No clock stations at the demo restaurant: their codes go with them, and
 * the entries that came from one keep no station (on delete set null).
 */
export async function clearDemoStations(): Promise<void> {
  await sql`delete from public.clock_stations
    where business_id = ${DEMO_RESTAURANT}`;
}

/**
 * The demo restaurant's running stations stopped, as the team's hours stop
 * one, by nobody in particular: the devices keep their cookies.
 */
export async function stopDemoStations(): Promise<void> {
  await sql`update public.clock_stations set stopped_at = now()
    where business_id = ${DEMO_RESTAURANT} and stopped_at is null`;
}

export type DemoStation = {
  name: string;
  stopped: boolean;
  seen: boolean;
  createdBy: string | null;
};

/**
 * Running stations of the demo restaurant, as other devices locked them: by
 * name, each with a secret nobody holds.
 */
export async function addDemoStations(names: readonly string[]): Promise<void> {
  for (const name of names) {
    const tokenHash = createHash("sha256")
      .update(randomBytes(32))
      .digest("hex");
    await sql`insert into public.clock_stations (business_id, name, token_hash)
      values (${DEMO_RESTAURANT}, ${name}, ${tokenHash})`;
  }
}

/**
 * How many devices began pairing since `since`, in every business: the
 * table start_station_pairing shares between them all.
 */
export async function pairingsSince(since: Date): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from private.station_pairings
    where created_at >= ${since}`;
  return row?.count ?? 0;
}

/** The demo restaurant's clock stations, oldest first; `createdBy` by phone. */
export async function demoStations(): Promise<DemoStation[]> {
  return await sql<DemoStation[]>`
    select s.name, s.stopped_at is not null as stopped,
      s.last_seen_at is not null as seen, p.phone as "createdBy"
    from public.clock_stations s
    left join public.profiles p on p.id = s.created_by
    where s.business_id = ${DEMO_RESTAURANT}
    order by s.created_at`;
}

/**
 * The demo restaurant's log lines of a device left as a station
 * (`clock.station.add`) since `since`, oldest first: the station's name as
 * logged, and who locked it, by phone.
 */
export async function demoStationAdds(
  since: Date,
): Promise<{ name: string | null; by: string | null }[]> {
  return await sql<{ name: string | null; by: string | null }[]>`
    select a.details ->> 'name' as name, p.phone as by
    from public.audit_log a
    left join public.profiles p on p.id = a.actor_id
    where a.business_id = ${DEMO_RESTAURANT}
      and a.action = 'clock.station.add' and a.created_at >= ${since}
    order by a.created_at, a.id`;
}

/** How many typed codes the person has had counted at the demo restaurant. */
export async function demoPunchAttempts(phone: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from private.punch_attempts a
    join public.profiles p on p.id = a.user_id
    where a.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}`;
  return row?.count ?? 0;
}

export type EntryProofs = {
  inProof: string | null;
  outProof: string | null;
  confirmed: boolean;
};

/** How each of the person's entries at the demo restaurant was made, oldest first. */
export async function demoEntryProofs(phone: string): Promise<EntryProofs[]> {
  return await sql<EntryProofs[]>`
    select e.in_proof as "inProof", e.out_proof as "outProof",
      e.confirmed_at is not null as confirmed
    from public.time_entries e
    join public.profiles p on p.id = e.user_id
    where e.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}
    order by e.clock_in`;
}

/**
 * How many rows of `action` the demo restaurant's log has had since `since`:
 * the log keeps earlier runs' rows on the same local database.
 */
export async function demoActivityActions(
  action: string,
  since: Date,
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${DEMO_RESTAURANT} and action = ${action}
      and created_at >= ${since}`;
  return row?.count ?? 0;
}

/** Whether breaks come off the hours at the demo restaurant. */
export async function setDemoUnpaidBreaks(unpaid: boolean): Promise<void> {
  await sql`
    update public.business_modules
    set settings = settings || ${sql.json({ unpaidBreaks: unpaid })}::jsonb
    where business_id = ${DEMO_RESTAURANT} and module_key = 'time_clock'`;
}

/** A module's stored settings at the demo restaurant, to put back afterwards. */
export async function demoModuleSettings(
  module: string,
): Promise<Record<string, unknown>> {
  const rows = await sql<{ settings: Record<string, unknown> }[]>`
    select settings from public.business_modules
    where business_id = ${DEMO_RESTAURANT} and module_key = ${module}`;
  return rows[0]?.settings ?? {};
}

/** Whether a module is on at the demo restaurant. */
export async function demoModuleEnabled(module: string): Promise<boolean> {
  const rows = await sql<{ enabled: boolean }[]>`
    select enabled from public.business_modules
    where business_id = ${DEMO_RESTAURANT} and module_key = ${module}`;
  return rows[0]?.enabled ?? false;
}

export async function setDemoModuleSettings(
  module: string,
  settings: Record<string, unknown>,
): Promise<void> {
  await sql`
    update public.business_modules
    set settings = ${sql.json(settings as never)}::jsonb
    where business_id = ${DEMO_RESTAURANT} and module_key = ${module}`;
}

export type DemoDetails = {
  name: string;
  accent: string;
  address: string | null;
  shabbatCity: string | null;
};

/** The demo restaurant's own details, to check a save and put them back. */
export async function demoBusinessDetails(): Promise<DemoDetails> {
  const rows = await sql<DemoDetails[]>`
    select name, accent, address, shabbat_city as "shabbatCity"
    from public.businesses where id = ${DEMO_RESTAURANT}`;
  const row = rows[0];
  if (!row) throw new Error("The demo restaurant is missing");
  return row;
}

/**
 * Whether the demo shop's week has a published schedule, and how many people
 * it puts on shifts. This week is the one today falls in, in the shop's zone.
 */
export async function demoShopWeek(): Promise<{
  published: boolean;
  assigned: number;
}> {
  const [row] = await sql<{ published: boolean; assigned: number }[]>`
    with week as (
      select w.id, w.schedule_published_at
      from public.schedule_weeks w
      join public.businesses b on b.id = w.business_id
      where b.slug = 'demo-shop'
        and (now() at time zone b.timezone)::date
          between w.starts_on and w.starts_on + 6
    )
    select
      coalesce(bool_or(week.schedule_published_at is not null), false) as published,
      (select count(*)::int from public.shift_assignments a
       join public.schedule_shifts s on s.id = a.shift_id
       where s.week_id in (select id from week)) as assigned
    from week`;
  return row ?? { published: false, assigned: 0 };
}

export async function setDemoBusinessDetails(
  details: DemoDetails,
): Promise<void> {
  await sql`
    update public.businesses
    set name = ${details.name}, accent = ${details.accent},
      address = ${details.address}, shabbat_city = ${details.shabbatCity}
    where id = ${DEMO_RESTAURANT}`;
}

/** How many saves of the demo restaurant's details its log holds. */
export async function demoDetailsLogged(): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${DEMO_RESTAURANT} and action = 'business.details'`;
  return rows[0]?.count ?? 0;
}

export type SavedAvailability = {
  weekday: number;
  start: string;
  end: string;
  note: string | null;
};

/** The person's saved ranges in the demo restaurant, by weekday (0 = Sunday). */
export async function availabilityOf(
  phone: string,
): Promise<SavedAvailability[]> {
  return await sql<SavedAvailability[]>`
    select extract(dow from r.day)::int as weekday,
      to_char(r.starts_at, 'HH24:MI') as start,
      to_char(r.ends_at, 'HH24:MI') as end, s.note
    from public.availability_submissions s
    join public.profiles p on p.id = s.user_id
    join public.availability_ranges r on r.submission_id = s.id
    where s.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}
    order by r.day, r.starts_at`;
}

/**
 * Send availability for next week to the demo restaurant as the person,
 * through the same database functions the app uses: 09:00–17:00 on the
 * week's first day. Opens the week if nobody has yet.
 */
export async function sendDemoAvailability(
  phone: string,
  note: string,
): Promise<void> {
  await sql`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    ),
    next_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from business
    ),
    week as (
      select starts_on,
        public.open_schedule_week(${DEMO_RESTAURANT}, starts_on,
          now() + interval '1 day') as id
      from next_week
    )
    select public.submit_availability(p.id, week.id,
      jsonb_build_array(jsonb_build_object(
        'day', week.starts_on::text, 'start', '09:00', 'end', '17:00')),
      ${note})
    from week, public.profiles p where p.phone = ${phone}`;
}

/**
 * Remove the demo restaurant's saved schedules, back to drafts. Its swap
 * requests go first, as they went with their shifts before
 * 20261115000200_swap_history.sql kept them: a waiting one may not lose its
 * shift, and each test starts with none.
 */
export async function clearSchedule(): Promise<void> {
  await sql`delete from public.shift_swaps
    where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from public.schedule_shifts
    where business_id = ${DEMO_RESTAURANT}`;
  await sql`update public.schedule_weeks
    set schedule_saved_at = null, schedule_published_at = null
    where business_id = ${DEMO_RESTAURANT}`;
}

/** Whether any of the demo restaurant's weeks has a published schedule. */
export async function schedulePublished(): Promise<boolean> {
  const [row] = await sql<{ published: boolean }[]>`
    select exists (
      select 1 from public.schedule_weeks
      where business_id = ${DEMO_RESTAURANT}
        and schedule_published_at is not null
    ) as published`;
  return row?.published ?? false;
}

export type SavedAssignment = {
  weekday: number;
  pattern: string | null;
  phone: string;
  /** The position key the person works in, or null. */
  position: string | null;
};

/**
 * Who the demo restaurant's saved schedules put on which shift, and in
 * which position: every week's, or only this week's or next week's, on the
 * restaurant's own clock.
 */
export async function scheduleAssignments(
  week?: "this" | "next",
): Promise<SavedAssignment[]> {
  const which = week ?? null;
  return await sql<SavedAssignment[]>`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    ),
    this_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        as starts_on
      from business
    )
    select extract(dow from s.day)::int as weekday,
      s.pattern_key as pattern, p.phone, a.position_key as position
    from public.schedule_shifts s
    join public.schedule_weeks w on w.id = s.week_id
    join public.shift_assignments a on a.shift_id = s.id
    join public.profiles p on p.id = a.user_id
    left join this_week t on true
    where s.business_id = ${DEMO_RESTAURANT}
      and (${which}::text is null
        or w.starts_on = t.starts_on
          + (case when ${which}::text = 'next' then 7 else 0 end))
    order by s.day, s.starts_at, p.phone`;
}

/**
 * Whether this week's or next week's schedule at the demo restaurant is
 * published, on its own clock.
 */
export async function demoWeekPublished(
  week: "this" | "next",
): Promise<boolean> {
  const [row] = await sql<{ published: boolean }[]>`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    ),
    this_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        as starts_on
      from business
    )
    select exists (
      select 1 from public.schedule_weeks w, this_week t
      where w.business_id = ${DEMO_RESTAURANT}
        and w.starts_on = t.starts_on + ${week === "next" ? 7 : 0}::int
        and w.schedule_published_at is not null
    ) as published`;
  return row?.published ?? false;
}

/** A shift of a week built for a test, by its day in the week. */
export type DemoWeekShift = {
  /** Days from the week's first day: 0 for its first. */
  offset: number;
  name: string;
  start: string;
  end: string;
  needed: number;
  pattern: string | null;
  /** Phone numbers, each with a position key or null. */
  people: [phone: string, position: string | null][];
};

/**
 * This week's schedule at the demo restaurant, the week a copy into next
 * week reads, through the database functions the app uses, as its manager:
 * saved as a draft, or published. Its first write, so days already over take
 * shifts too (a week never published is free,
 * 20261115000300_running_week.sql): callers clear the schedule first. Opens
 * the week if nobody has yet.
 */
export async function buildDemoThisWeek(
  shifts: readonly DemoWeekShift[],
  publish: boolean,
): Promise<void> {
  await buildDemoWeek("this", shifts, publish);
}

/**
 * Next week's schedule at the demo restaurant, as `buildDemoThisWeek` writes
 * this week's: only these shifts, saved as a draft or published, as its
 * manager. Callers clear the schedule first.
 */
export async function buildDemoNextWeek(
  shifts: readonly DemoWeekShift[],
  publish: boolean,
): Promise<void> {
  await buildDemoWeek("next", shifts, publish);
}

async function buildDemoWeek(
  which: "this" | "next",
  shifts: readonly DemoWeekShift[],
  publish: boolean,
): Promise<void> {
  const phones = [
    ...new Set(shifts.flatMap((shift) => shift.people.map(([phone]) => phone))),
  ];
  const ids =
    phones.length > 0
      ? await sql<{ phone: string; id: string }[]>`
          select phone, id::text from public.profiles
          where phone in ${sql(phones)}`
      : [];
  const [week] = await sql<{ id: string; starts_on: string }[]>`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    ),
    this_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + (case when ${which}::text = 'next' then 7 else 0 end) as starts_on
      from business
    )
    select public.open_schedule_week(${DEMO_RESTAURANT}, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as starts_on
    from this_week`;
  if (!week) throw new Error(`Could not open ${which} week`);
  const first = Date.parse(`${week.starts_on}T00:00:00Z`);
  const sent = shifts.map((shift) => ({
    day: new Date(first + shift.offset * 86_400_000).toISOString().slice(0, 10),
    name: shift.name,
    start: shift.start,
    end: shift.end,
    needed: shift.needed,
    pattern: shift.pattern,
    assignees: shift.people.map(([phone, position]) => ({
      user: ids.find((row) => row.phone === phone)?.id,
      position,
    })),
  }));
  const manager = "00000000-0000-4000-a000-000000000002";
  if (publish) {
    await sql`select public.publish_week_schedule(${manager}, ${week.id},
      ${sql.json(sent)})`;
  } else {
    await sql`select public.save_week_schedule(${manager}, ${week.id},
      ${sql.json(sent)})`;
  }
}

export type SavedShift = {
  weekday: number;
  name: string;
  start: string;
  end: string;
  needed: number;
  pattern: string | null;
};

/** The demo restaurant's saved shifts, day by day and earliest first. */
export async function scheduleShifts(): Promise<SavedShift[]> {
  return await sql<SavedShift[]>`
    select extract(dow from day)::int as weekday, name,
      to_char(starts_at, 'HH24:MI') as start,
      to_char(ends_at, 'HH24:MI') as "end",
      needed, pattern_key as pattern
    from public.schedule_shifts
    where business_id = ${DEMO_RESTAURANT}
    order by day, starts_at, name`;
}

export type SavedShiftId = { name: string; id: string };

/**
 * The demo restaurant's saved shifts by name with their ids, day by day and
 * earliest first: a shift written in place keeps its id.
 */
export async function scheduleShiftIds(): Promise<SavedShiftId[]> {
  return await sql<SavedShiftId[]>`
    select name, id::text as id
    from public.schedule_shifts
    where business_id = ${DEMO_RESTAURANT}
    order by day, starts_at, name`;
}

/**
 * Put people on next week's Sunday shifts of the demo restaurant through
 * the database functions the app uses, as its manager: a draft, or
 * published to the team. `morning` and `evening` are phone numbers, each
 * with a position key or null. Opens the week if nobody has yet. Returns
 * the week's first day (YYYY-MM-DD), as its link names it (`?week=`).
 */
export async function scheduleDemoSunday(
  people: {
    morning: [phone: string, position: string | null][];
    evening: [phone: string, position: string | null][];
  },
  publish: boolean,
): Promise<string> {
  const ids = await sql<{ phone: string; id: string }[]>`
    select phone, id::text from public.profiles
    where phone in ${sql([...people.morning, ...people.evening].map(([p]) => p))}`;
  const id = (phone: string) => ids.find((r) => r.phone === phone)?.id;
  const [week] = await sql<{ id: string; starts_on: string }[]>`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    ),
    next_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from business
    )
    select public.open_schedule_week(${DEMO_RESTAURANT}, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as starts_on
    from next_week`;
  if (!week) throw new Error("Could not open next week");
  const assignees = (list: [string, string | null][]) =>
    list.map(([phone, position]) => ({ user: id(phone), position }));
  const shifts = [
    {
      day: week.starts_on,
      name: "בוקר",
      start: "09:00",
      end: "16:00",
      needed: 3,
      pattern: "morning",
      assignees: assignees(people.morning),
    },
    {
      day: week.starts_on,
      name: "ערב",
      start: "16:00",
      end: "23:30",
      needed: 4,
      pattern: "evening",
      assignees: assignees(people.evening),
    },
  ];
  const manager = "00000000-0000-4000-a000-000000000002";
  if (publish) {
    await sql`select public.publish_week_schedule(${manager}, ${week.id},
      ${sql.json(shifts)})`;
  } else {
    await sql`select public.save_week_schedule(${manager}, ${week.id},
      ${sql.json(shifts)})`;
  }
  return week.starts_on;
}

/**
 * Another screen puts someone on one of next week's saved Sunday shifts at
 * the demo restaurant meanwhile (`pattern`: "morning" or "evening"), as
 * its save leaves it: the shift keeps its id, and what is seen of it (its
 * digest, `private.week_digests`) changes, so a screen that read it before
 * and sends it changed is refused (`weekMoved`), while one that sends it as
 * it was read leaves it so. Written straight to the table: a save from
 * another screen checks nothing this one needs.
 */
export async function putOnDemoNextSunday(
  pattern: "morning" | "evening",
  phone: string,
): Promise<void> {
  const added = await sql`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    ),
    next_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from business
    )
    insert into public.shift_assignments
      (shift_id, business_id, user_id, position_key)
    select s.id, s.business_id, p.id, null
    from public.schedule_shifts s
    join public.schedule_weeks w on w.id = s.week_id
    join next_week n on w.starts_on = n.starts_on and s.day = n.starts_on
    join public.profiles p on p.phone = ${phone}
    where s.business_id = ${DEMO_RESTAURANT} and s.pattern_key = ${pattern}
    returning shift_id`;
  if (added.length !== 1) {
    throw new Error(`No saved ${pattern} next Sunday to put ${phone} on`);
  }
}

/** The tests that waited out midnight, the ones `scheduleDemoToday` serves. */
const clearOfMidnight = new WeakSet<TestInfo>();

/**
 * Put people on a morning shift today at the demo restaurant, in this week's
 * schedule published to the team, through the database functions the app
 * uses, as its manager. Phone numbers, each with a position key or null.
 * Always the week's first publish (callers clear the schedule first): a week
 * never published is free, while a published one under way keeps what has
 * begun and takes no new shift that has (20261115000300_running_week.sql).
 * Today is the restaurant's when this runs, and every test that puts a shift
 * on it then reads it on a screen, where over midnight it is yesterday's: so
 * the test waits out midnight first (`waitOutDemoMidnight`), and one that
 * forgot fails here on every run, not only on the night it crosses midnight.
 */
export async function scheduleDemoToday(
  people: [phone: string, position: string | null][],
  times: { start: string; end: string } = { start: "09:00", end: "16:00" },
): Promise<void> {
  if (!clearOfMidnight.has(test.info())) {
    throw new Error(
      "scheduleDemoToday: await waitOutDemoMidnight(testInfo) at the test's start first, so today stays today until it ends",
    );
  }
  const ids = await sql<{ phone: string; id: string }[]>`
    select phone, id::text from public.profiles
    where phone in ${sql(people.map(([phone]) => phone))}`;
  const [week] = await sql<{ id: string; today: string }[]>`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    )
    select public.open_schedule_week(${DEMO_RESTAURANT},
        today - ((extract(dow from today)::int - starts_on + 7) % 7),
        now() + interval '1 day')::text as id,
      today::text as today
    from business`;
  if (!week) throw new Error("Could not open this week");
  const shifts = [
    {
      day: week.today,
      name: "בוקר",
      ...times,
      needed: 3,
      pattern: "morning",
      assignees: people.map(([phone, position]) => ({
        user: ids.find((row) => row.phone === phone)?.id,
        position,
      })),
    },
  ];
  const manager = "00000000-0000-4000-a000-000000000002";
  await sql`select public.publish_week_schedule(${manager}, ${week.id},
    ${sql.json(shifts)})`;
}

/**
 * Waits out midnight at the demo restaurant, on its own clock, when it is
 * closer than the test's own time and two minutes more, and adds the wait to
 * that time. A test that puts a shift on today (`scheduleDemoToday`) and then
 * reads it on the screens keeps one day from start to end, and a shift to
 * 23:59 is still on at its end. Never a skip: near midnight only, a wait of
 * at most the test's time and two minutes. Called at the test's start (after
 * `test.slow()` or `test.setTimeout`, which it counts), before anything that
 * reads the day.
 */
export async function waitOutDemoMidnight(testInfo: TestInfo): Promise<void> {
  clearOfMidnight.add(testInfo);
  const [row] = await sql<{ ms: number }[]>`
    with business as (
      select now() at time zone b.timezone as local
      from public.businesses b
      where b.id = ${DEMO_RESTAURANT}
    )
    select floor(extract(epoch from
        (date_trunc('day', local) + interval '1 day') - local) * 1000)::int
      as ms
    from business`;
  if (!row) throw new Error("No demo restaurant");
  if (row.ms >= testInfo.timeout + 2 * 60_000) return;
  const wait = row.ms + 1_000;
  // A timeout of 0 is none.
  if (testInfo.timeout > 0) testInfo.setTimeout(testInfo.timeout + wait);
  await new Promise((resolve) => setTimeout(resolve, wait));
}

export type RunningWeekClock = {
  /** The first day of the week running now, in the restaurant's zone. */
  startsOn: string;
  /** Today there. */
  today: string;
  /** Minutes since the week's first midnight, by the wall clock. */
  sinceStart: number;
  /** Minutes until the next week's first midnight, by the wall clock. */
  untilEnd: number;
  /** Minutes since today's midnight, by the wall clock. */
  minuteOfDay: number;
};

/**
 * Where the real clock is in the demo restaurant's week running now (its
 * own `weekStartsOn` and zone): specs of the running week seed it relative
 * to now and skip near its edges, as the server's clock can't be faked.
 */
export async function demoRunningWeekClock(): Promise<RunningWeekClock> {
  return await runningWeekClockOf(DEMO_RESTAURANT);
}

/** Where the real clock is in a business's week running now. */
async function runningWeekClockOf(business: string): Promise<RunningWeekClock> {
  const [row] = await sql<RunningWeekClock[]>`
    with business as (
      select now() at time zone b.timezone as local,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${business}
    ),
    week as (
      select local,
        local::date - ((extract(dow from local)::int - starts_on + 7) % 7)
          as start
      from business
    )
    select start::text as "startsOn", local::date::text as today,
      floor(extract(epoch from local - start::timestamp) / 60)::int
        as "sinceStart",
      floor(extract(epoch from (start + 7)::timestamp - local) / 60)::int
        as "untilEnd",
      (extract(hour from local) * 60 + extract(minute from local))::int
        as "minuteOfDay"
    from week`;
  if (!row) throw new Error("The business has no scheduling");
  return row;
}

/**
 * This week's schedule at the demo restaurant, published to the team
 * relative to the real clock, through the database functions the app uses,
 * as its manager, all of it today (callers skip near midnight and near the
 * week's edges, `demoRunningWeekClock`): "בוקר" began an hour ago and runs
 * for another, with `begun` on it (one place still open); "ערב" starts when
 * it ends, for an hour, with nobody on it (its place freed); "לילה" starts
 * then too, with `untouched` on it, who asks to give it away. The week's
 * first publish, so what has begun publishes as it stands (a week never
 * published is free, 20261115000300_running_week.sql). By phone number.
 */
export async function publishDemoRunningWeek(
  begun: string,
  untouched: string,
): Promise<void> {
  const ids = await sql<{ phone: string; id: string }[]>`
    select phone, id::text from public.profiles
    where phone in ${sql([begun, untouched])}`;
  const id = (phone: string) => ids.find((r) => r.phone === phone)?.id;
  const [week] = await sql<
    {
      id: string;
      today: string;
      began: string;
      turns: string;
      ends: string;
    }[]
  >`
    with business as (
      select date_trunc('minute', now() at time zone b.timezone) as local,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    )
    select public.open_schedule_week(${DEMO_RESTAURANT},
        local::date - ((extract(dow from local)::int - starts_on + 7) % 7),
        now() + interval '1 day')::text as id,
      local::date::text as today,
      to_char(local - interval '1 hour', 'HH24:MI') as began,
      to_char(local + interval '1 hour', 'HH24:MI') as turns,
      to_char(local + interval '2 hours', 'HH24:MI') as ends
    from business`;
  if (!week) throw new Error("Could not open this week");
  const shifts = [
    {
      day: week.today,
      name: "בוקר",
      start: week.began,
      end: week.turns,
      needed: 2,
      pattern: "morning",
      assignees: [{ user: id(begun), position: null }],
    },
    {
      day: week.today,
      name: "ערב",
      start: week.turns,
      end: week.ends,
      needed: 1,
      pattern: "evening",
      assignees: [],
    },
    {
      day: week.today,
      name: "לילה",
      start: week.turns,
      end: week.ends,
      needed: 1,
      pattern: null,
      assignees: [{ user: id(untouched), position: null }],
    },
  ];
  const manager = "00000000-0000-4000-a000-000000000002";
  await sql`select public.publish_week_schedule(${manager}, ${week.id},
    ${sql.json(shifts)})`;
  await sql`
    select public.request_shift_swap(p.id, s.id)
    from public.profiles p, public.schedule_shifts s
    where p.phone = ${untouched} and s.week_id = ${week.id}
      and s.name = 'לילה'`;
}

/**
 * This week's schedule at the demo restaurant saved and not published,
 * relative to the real clock, through the database functions the app uses,
 * as its manager, as a draft saved before the week turned stays (the
 * running-week plan's R4): one shift today, "ערב", starting in an hour for an
 * hour, with `person` on it, so nothing still to start lacks anyone; with
 * `needed` above one, the same shift with places still open in it (the
 * fill's offer on the week running now). Callers skip near the week's
 * edges and near midnight (`demoRunningWeekClock`). By phone number.
 */
export async function saveDemoRunningWeek(
  person: string,
  needed = 1,
): Promise<void> {
  const [profile] = await sql<{ id: string }[]>`
    select id::text from public.profiles where phone = ${person}`;
  const [week] = await sql<
    { id: string; today: string; starts: string; ends: string }[]
  >`
    with business as (
      select date_trunc('minute', now() at time zone b.timezone) as local,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${DEMO_RESTAURANT}
    )
    select public.open_schedule_week(${DEMO_RESTAURANT},
        local::date - ((extract(dow from local)::int - starts_on + 7) % 7),
        now() + interval '1 day')::text as id,
      local::date::text as today,
      to_char(local + interval '1 hour', 'HH24:MI') as starts,
      to_char(local + interval '2 hours', 'HH24:MI') as ends
    from business`;
  if (!profile || !week) throw new Error("Could not open this week");
  const manager = "00000000-0000-4000-a000-000000000002";
  await sql`select public.save_week_schedule(${manager}, ${week.id},
    ${sql.json([
      {
        day: week.today,
        name: "ערב",
        start: week.starts,
        end: week.ends,
        needed,
        pattern: "evening",
        assignees: [{ user: profile.id, position: null }],
      },
    ])})`;
}

export type SavedSwap = {
  status: string;
  from: string;
  to: string | null;
};

/** The demo restaurant's shift swaps, oldest first, by phone number. */
export async function demoSwaps(): Promise<SavedSwap[]> {
  return await sql<SavedSwap[]>`
    select w.status::text as status, r.phone as "from", t.phone as "to"
    from public.shift_swaps w
    join public.profiles r on r.id = w.requested_by
    left join public.profiles t on t.id = w.taken_by
    where w.business_id = ${DEMO_RESTAURANT}
    order by w.created_at`;
}

/**
 * One worker gives away their shift of next week's Sunday (`pattern`) and
 * a colleague takes it, through the database functions the app uses, so
 * the request waits for a manager. By phone number.
 */
export async function takenDemoSwap(
  pattern: string,
  from: string,
  to: string,
): Promise<void> {
  await sql`
    with people as (
      select
        (select id from public.profiles where phone = ${from}) as giver,
        (select id from public.profiles where phone = ${to}) as taker
    ),
    shift as (
      select s.id from public.schedule_shifts s
      where s.business_id = ${DEMO_RESTAURANT} and s.pattern_key = ${pattern}
      order by s.day desc limit 1
    )
    select public.take_shift_swap(people.taker,
      public.request_shift_swap(people.giver, shift.id))
    from people, shift`;
}

/**
 * Lets the door's reset run now: it skips a demo business reset in the last
 * few seconds, which another screen size's run may have just done.
 */
export async function allowDemoReset(): Promise<void> {
  await sql`update private.demo_businesses set reset_at = null`;
}

/**
 * One of the demo restaurant's own sentences (`business_wording`), written
 * straight to the local database as the console will. Null clears it.
 */
export async function setDemoWording(
  key: string,
  sentence: string | null,
  base: string,
): Promise<void> {
  if (sentence === null) {
    await sql`delete from public.business_wording
      where business_id = ${DEMO_RESTAURANT} and key = ${key}`;
  } else {
    await sql`insert into public.business_wording
        (business_id, key, sentence, base_sentence)
      values (${DEMO_RESTAURANT}, ${key}, ${sentence}, ${base})
      on conflict (business_id, key) do update
      set sentence = excluded.sentence, base_sentence = excluded.base_sentence`;
  }
}

/** One of the demo restaurant's own sentences, or null when it has none. */
export async function demoWording(key: string): Promise<string | null> {
  const rows = await sql<{ sentence: string }[]>`
    select sentence from public.business_wording
    where business_id = ${DEMO_RESTAURANT} and key = ${key}`;
  return rows[0]?.sentence ?? null;
}

/** Remove the person's notifications at the demo restaurant: an empty inbox. */
export async function clearNotifications(phone: string): Promise<void> {
  await sql`delete from public.notifications n using public.profiles p
    where n.business_id = ${DEMO_RESTAURANT} and n.user_id = p.id
      and p.phone = ${phone}`;
}

/**
 * The person gives away their shift of next week's Sunday (`pattern`) at the
 * demo restaurant, through the database function the app uses.
 */
export async function requestDemoSwap(
  pattern: string,
  phone: string,
): Promise<void> {
  await sql`
    with shift as (
      select s.id from public.schedule_shifts s
      where s.business_id = ${DEMO_RESTAURANT} and s.pattern_key = ${pattern}
      order by s.day desc limit 1
    )
    select public.request_shift_swap(p.id, shift.id)
    from public.profiles p, shift where p.phone = ${phone}`;
}

/** The person takes the demo restaurant's open request. */
export async function takeDemoSwap(phone: string): Promise<void> {
  await sql`
    select public.take_shift_swap(p.id, w.id)
    from public.profiles p, public.shift_swaps w
    where p.phone = ${phone} and w.business_id = ${DEMO_RESTAURANT}
      and w.status = 'open'`;
}

/** The demo restaurant's manager approves or declines its taken request. */
export async function decideDemoSwap(approve: boolean): Promise<void> {
  const manager = "00000000-0000-4000-a000-000000000002";
  await sql`
    select public.decide_shift_swap(${manager}, w.id, ${approve})
    from public.shift_swaps w
    where w.business_id = ${DEMO_RESTAURANT} and w.status = 'taken'`;
}

/** A person's stored photo path, by phone number; null when they have none. */
export async function demoPhotoPath(phone: string): Promise<string | null> {
  const rows = await sql<{ path: string | null }[]>`
    select avatar_path as path from public.profiles where phone = ${phone}`;
  return rows[0]?.path ?? null;
}

/**
 * The person's profile back to how the demo starts: no photo, no line, the
 * default cover, no form of address, and the demo's name for them, from its
 * definition as the door's reset reads it. The file stays in Storage,
 * unreferenced, as after the door's reset, until the daily clean-up takes it
 * a day on (20261127000300_files_server_only.sql).
 */
export async function clearDemoProfile(phone: string): Promise<void> {
  await sql`update public.profiles
    set avatar_path = null, bio = null, cover = null, address_form = null
    where phone = ${phone}`;
  await sql`update public.profiles p set full_name = person.name
    from private.demo_businesses d,
      jsonb_to_recordset(d.definition -> 'people')
        as person (user_id uuid, name text)
    where p.id = person.user_id and p.phone = ${phone}`;
}

/** A demo person's own name now (`profiles.full_name`), by phone number. */
export async function demoOwnName(phone: string): Promise<string | null> {
  const [row] = await sql<{ name: string | null }[]>`
    select full_name as name from public.profiles where phone = ${phone}`;
  return row?.name ?? null;
}

/** Whether Storage keeps a profile photo, by its path. SQL never removes one. */
export async function avatarStored(path: string): Promise<boolean> {
  const [row] = await sql<{ kept: boolean }[]>`
    select exists (
      select 1 from storage.objects o
      where o.bucket_id = 'avatars' and o.name = ${path}
    ) as kept`;
  return row?.kept ?? false;
}

/**
 * Makes a stored profile photo as old as if it was put there `days` days
 * ago, for the daily clean-up to find once it is a day old and no profile
 * points at it (`public.expired_avatars`).
 */
export async function ageAvatar(path: string, days: number): Promise<void> {
  await sql`update storage.objects
    set created_at = now() - make_interval(days => ${days}::integer)
    where bucket_id = 'avatars' and name = ${path}`;
}

/**
 * A real business for the notifications that reach a phone, which demo
 * businesses never get: an owner and a worker of their own (their numbers
 * are in no other spec), with the worker on a published shift next Sunday.
 * Made afresh each run, through the database functions the app uses.
 */
export const PUSH_BUSINESS = "00000000-0000-4000-b000-0000000000e2";
export const PUSH_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000961",
    name: "אורית התראות",
    local: "050-000-0961",
    e164: "+972500000961",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000000962",
    name: "גיל התראות",
    local: "050-000-0962",
    e164: "+972500000962",
  },
} as const;

/**
 * A real business goes with its records: its log is kept
 * (20261110000100_hours_kept.sql), so the purge, which only the database's
 * owner may run, clears it first, in the same transaction.
 */
async function deleteRealBusiness(id: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select private.purge_business_records(${id}::uuid)`;
    await tx`delete from public.businesses where id = ${id}`;
  });
}

type RealPerson = { id: string; name: string; e164: string };

/** Logins for people of a real business, made when missing, with their names. */
async function ensureLogins(people: readonly RealPerson[]): Promise<void> {
  for (const person of people) {
    await sql`
      insert into auth.users (
        instance_id, id, aud, role, phone, phone_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change,
        email_change_token_new, email_change_token_current, phone_change,
        phone_change_token, reauthentication_token
      )
      values (
        '00000000-0000-0000-0000-000000000000', ${person.id}, 'authenticated',
        'authenticated', ${person.e164.slice(1)}, now(),
        '{"provider":"phone","providers":["phone"]}', '{}', now(), now(),
        '', '', '', '', '', '', '', ''
      )
      on conflict (id) do nothing`;
    await sql`update public.profiles set full_name = ${person.name}
      where id = ${person.id}`;
  }
}

/**
 * A real business made afresh, from the shop's template, through the
 * database functions the app uses: its owner and worker (their logins made
 * when missing, their devices forgotten), the worker on a published morning
 * shift next Sunday.
 */
async function openRealBusiness(business: {
  id: string;
  slug: string;
  name: string;
  owner: RealPerson;
  worker: RealPerson;
}): Promise<void> {
  const people = [business.owner, business.worker];
  await deleteRealBusiness(business.id);
  await ensureLogins(people);
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(people.map((p) => p.id))}`;
  await sql`insert into public.businesses (id, slug, name)
    values (${business.id}, ${business.slug}, ${business.name})`;
  await sql`select public.apply_template(${business.id}, 'retail')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${business.id}, ${business.owner.id}, 'owner'),
      (${business.id}, ${business.worker.id}, 'worker')`;

  const [week] = await sql<{ id: string; starts_on: string }[]>`
    with business as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${business.id}
    ),
    next_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from business
    )
    select public.open_schedule_week(${business.id}, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as starts_on
    from next_week`;
  if (!week) throw new Error("Could not open next week");
  await sql`select public.publish_week_schedule(${business.owner.id}, ${week.id},
    ${sql.json([
      {
        day: week.starts_on,
        name: "בוקר",
        start: "09:00",
        end: "16:00",
        needed: 1,
        assignees: [{ user: business.worker.id, position: null }],
      },
    ])})`;
}

export async function openPushBusiness(): Promise<void> {
  await openRealBusiness({
    id: PUSH_BUSINESS,
    slug: "push-e2e",
    name: "עסק להתראות",
    ...PUSH_PEOPLE,
  });
}

/** The person's saved devices: where each sends, and its kind. */
export async function pushDevices(
  userId: string,
): Promise<{ endpoint: string; label: string | null }[]> {
  return await sql<{ endpoint: string; label: string | null }[]>`
    select endpoint, label from public.push_subscriptions
    where user_id = ${userId} order by created_at`;
}

/** When the person's newest device last asked /push/inbox what to show. */
export async function pushFetchedAt(userId: string): Promise<string | null> {
  const [row] = await sql<{ at: string | null }[]>`
    select max(last_fetched_at)::text as at from public.push_subscriptions
    where user_id = ${userId}`;
  return row?.at ?? null;
}

/**
 * A line for the push business's owner, written as the producers write them:
 * queued for their phone when they have a device.
 */
export async function notifyPushOwner(): Promise<void> {
  await sql`select private.notify(
    ${PUSH_BUSINESS}::uuid, array[${PUSH_PEOPLE.owner.id}::uuid], 'team.joined',
    ${sql.json({ person: PUSH_PEOPLE.worker.id })}::jsonb,
    actor => ${PUSH_PEOPLE.worker.id}::uuid,
    audience => 'manager',
    dedupe => ${`team.joined:e2e:${Date.now()}`}
  )`;
}

/** Forget the business and its people's devices, when the spec is done. */
export async function closePushBusiness(): Promise<void> {
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(Object.values(PUSH_PEOPLE).map((p) => p.id))}`;
  await deleteRealBusiness(PUSH_BUSINESS);
}

/**
 * Two real businesses whose books one person keeps (payroll P3b), for what
 * demo businesses never do: lines that reach a phone. Rotem's number is in
 * no other spec. She joined the first a day before the second, so with no
 * choice made the app opens the first. Made afresh each run.
 */
export const SWITCH_PERSON = {
  id: "00000000-0000-4000-a000-000000000981",
  name: "רותם ספרים",
  local: "050-000-0981",
  e164: "+972500000981",
} as const;
export const SWITCH_BUSINESSES = {
  first: {
    id: "00000000-0000-4000-b000-0000000000e5",
    slug: "switch-e2e-first",
    name: "המאפייה של רותם",
  },
  second: {
    id: "00000000-0000-4000-b000-0000000000e6",
    slug: "switch-e2e-second",
    name: "המספרה של רותם",
  },
} as const;

/** Both go with their records, which only the purge may delete. */
async function deleteSwitchBusinesses(): Promise<void> {
  await sql.begin(async (tx) => {
    for (const business of Object.values(SWITCH_BUSINESSES)) {
      await tx`select private.purge_business_records(${business.id}::uuid)`;
      await tx`delete from public.businesses where id = ${business.id}`;
    }
  });
}

export async function openSwitchBusinesses(): Promise<void> {
  await deleteSwitchBusinesses();
  await sql`
    insert into auth.users (
      instance_id, id, aud, role, phone, phone_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change,
      email_change_token_new, email_change_token_current, phone_change,
      phone_change_token, reauthentication_token
    )
    values (
      '00000000-0000-0000-0000-000000000000', ${SWITCH_PERSON.id}, 'authenticated',
      'authenticated', ${SWITCH_PERSON.e164.slice(1)}, now(),
      '{"provider":"phone","providers":["phone"]}', '{}', now(), now(),
      '', '', '', '', '', '', '', ''
    )
    on conflict (id) do nothing`;
  await sql`update public.profiles set full_name = ${SWITCH_PERSON.name}
    where id = ${SWITCH_PERSON.id}`;
  for (const business of Object.values(SWITCH_BUSINESSES)) {
    await sql`insert into public.businesses (id, slug, name)
      values (${business.id}, ${business.slug}, ${business.name})`;
    await sql`select public.apply_template(${business.id}, 'retail')`;
  }
  await sql`insert into public.memberships (business_id, user_id, role, created_at)
    values
      (${SWITCH_BUSINESSES.first.id}, ${SWITCH_PERSON.id}, 'accountant',
        now() - interval '1 day'),
      (${SWITCH_BUSINESSES.second.id}, ${SWITCH_PERSON.id}, 'accountant', now())`;
}

/** Forget both businesses, when the spec is done. */
export async function closeSwitchBusinesses(): Promise<void> {
  await deleteSwitchBusinesses();
}

/**
 * A line for Rotem in one of the two businesses, written as the producers
 * write them: she was given access to the hours there. `pushed`, as if it
 * had gone to her phone just now. Returns its id.
 */
export async function notifySwitchPerson(
  business: keyof typeof SWITCH_BUSINESSES,
  pushed: boolean,
): Promise<string> {
  const id = SWITCH_BUSINESSES[business].id;
  const dedupe = `access.pay_granted:e2e:${business}:${Date.now()}`;
  await sql`select private.notify(
    ${id}::uuid, array[${SWITCH_PERSON.id}::uuid], 'access.pay_granted',
    actor => null::uuid,
    about => 'time_clock'::public.module_key,
    dedupe => ${dedupe}
  )`;
  const [line] = await sql<{ id: string }[]>`
    select n.id from public.notifications n
    where n.business_id = ${id} and n.user_id = ${SWITCH_PERSON.id}
      and n.dedupe_key = ${dedupe}`;
  if (!line) throw new Error(`No line for Rotem in the ${business} business`);
  if (pushed) {
    await sql`update public.notifications
      set push_state = 'sent', pushed_at = now() where id = ${line.id}`;
  }
  return line.id;
}

/** Whether a line has been read. */
export async function notificationRead(id: string): Promise<boolean> {
  const [row] = await sql<{ read: boolean }[]>`
    select read_at is not null as read from public.notifications
    where id = ${id}`;
  return row?.read ?? false;
}

/** A demo person's line about themselves, written straight to the local database. */
export async function setDemoBio(
  phone: string,
  bio: string | null,
): Promise<void> {
  await sql`update public.profiles set bio = ${bio} where phone = ${phone}`;
}

/** How the app addresses a demo person, written straight to the local database. */
export async function setDemoAddressForm(
  phone: string,
  form: "f" | "m" | "x" | null,
): Promise<void> {
  await sql`update public.profiles set address_form = ${form}
    where phone = ${phone}`;
}

/** The line, the cover and the form of address a demo person has now. */
export async function demoProfile(phone: string): Promise<{
  bio: string | null;
  cover: string | null;
  addressForm: string | null;
}> {
  const [row] = await sql<
    { bio: string | null; cover: string | null; addressForm: string | null }[]
  >`
    select bio, cover, address_form as "addressForm" from public.profiles
    where phone = ${phone}`;
  return row ?? { bio: null, cover: null, addressForm: null };
}

/**
 * The demo shop back to how it starts, as the door's reset does it: its
 * people, their profiles and this week's published schedule.
 */
export async function resetDemoShop(): Promise<void> {
  await allowDemoReset();
  await sql`select public.reset_demo_business(
    '00000000-0000-4000-b000-000000000002')`;
}

/**
 * The demo restaurant's lists as its reset leaves them: every list gone with
 * its lines, and the example lists sent again (the kitchen's opening list to
 * Noa with two checks done, the floor's to the floor, both by the manager,
 * and from L5 the bar's order to the storeroom, sent by Shiran of the bar
 * with its first item given by Yoav), through the same function the reset
 * ends with.
 */
export async function resetDemoLists(): Promise<void> {
  await sql`delete from public.lists where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from public.notifications
    where business_id = ${DEMO_RESTAURANT} and kind like 'lists.%'`;
  await sql`select private.seed_demo_lists(${DEMO_RESTAURANT})`;
}

export type DemoList = {
  id: string;
  name: string;
  status: string;
  done: number;
  total: number;
};

/** The demo restaurant's lists by name, newest first. */
export async function demoLists(name: string): Promise<DemoList[]> {
  return await sql<DemoList[]>`
    select l.id, l.name, l.status,
      (select count(*)::int from public.list_items i where i.list_id = l.id and i.done) as done,
      (select count(*)::int from public.list_items i where i.list_id = l.id) as total
    from public.lists l
    where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
    order by l.created_at desc`;
}

export type DemoListItem = {
  reading: number | null;
  comment: string | null;
  /** Who did it, by their phone. */
  doneBy: string | null;
  /** How many rows its history has (L6a). */
  changes: number;
};

/**
 * An item of the demo restaurant's newest list of this name, by its label:
 * its reading and comment, who did it, and how many changes its history
 * keeps (`public.list_item_changes`, L6a).
 */
export async function demoListItem(
  name: string,
  label: string,
): Promise<DemoListItem | null> {
  const [row] = await sql<DemoListItem[]>`
    select i.reading::float8 as reading, i.comment, p.phone as "doneBy",
      (select count(*)::int from public.list_item_changes c where c.item_id = i.id) as changes
    from public.list_items i
    join public.lists l on l.id = i.list_id
    left join public.profiles p on p.id = i.done_by
    where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
      and i.label = ${label}
    order by l.created_at desc
    limit 1`;
  return row ?? null;
}

/**
 * Someone saves an item of the demo restaurant's newest list of this name,
 * as their own screen would (`public.set_list_item`, which writes its
 * history, L6a): a second person's change, for the screen on test to read.
 * Null clears it.
 */
export async function setDemoListItem(
  phone: string,
  name: string,
  label: string,
  result: { [field: string]: string | number | boolean } | null,
): Promise<void> {
  await sql`select public.set_list_item(
    (select p.id from public.profiles p where p.phone = ${phone}),
    (select i.id from public.list_items i
      join public.lists l on l.id = i.list_id
      where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
        and i.label = ${label}
      order by l.created_at desc
      limit 1),
    ${result === null ? null : sql.json(result)}::jsonb)`;
}

/**
 * Someone cancels the demo restaurant's newest list of this name, or opens it
 * again, at a chosen moment, as their own screen would (`public.cancel_list`,
 * `public.reopen_list`, which keeps the close it undid in
 * `public.list_reopens`, L6a): a list's timeline for the screen on test.
 */
export async function closeDemoList(
  phone: string,
  name: string,
  how: "cancel" | "reopen",
  at: Date,
): Promise<void> {
  const [row] = await sql<{ actor: string; list: string }[]>`
    select
      (select p.id from public.profiles p where p.phone = ${phone}) as actor,
      (select l.id from public.lists l
        where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
        order by l.created_at desc
        limit 1) as list`;
  if (!row?.actor || !row.list) throw new Error(`No list ${name} for ${phone}`);
  if (how === "cancel") {
    await sql`select public.cancel_list(${row.actor}::uuid, ${row.list}::uuid, ${at}::timestamptz)`;
  } else {
    await sql`select public.reopen_list(${row.actor}::uuid, ${row.list}::uuid, ${at}::timestamptz)`;
  }
}

/**
 * Someone finishes the demo restaurant's newest list of this name, as their
 * own screen would (`public.finish_list`): its required items done first.
 */
export async function finishDemoList(
  phone: string,
  name: string,
): Promise<void> {
  await sql`select public.finish_list(
    (select p.id from public.profiles p where p.phone = ${phone}),
    (select l.id from public.lists l
      where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
      order by l.created_at desc
      limit 1))`;
}

/**
 * The finish of the demo restaurant's newest list of this name, moved back
 * `minutes` (L6b-1): past the five minutes its finisher has to take it back,
 * so a screen reads it as closed for good. Only the finish moves.
 */
export async function backdateDemoListFinish(
  name: string,
  minutes: number,
): Promise<void> {
  await sql`
    update public.lists l
    set finished_at = l.finished_at - make_interval(mins => ${minutes})
    where l.id = (
      select x.id from public.lists x
      where x.business_id = ${DEMO_RESTAURANT} and x.name = ${name}
      order by x.created_at desc
      limit 1)
      and l.status = 'finished'`;
}

/**
 * The demo restaurant's newest list of this name, opened (and due) `hours`
 * earlier (L6b-2): a list of an earlier day, for "עוד אפשר לתקן". Its finish
 * stays where it is (`backdateDemoListFinish` moves it).
 */
export async function backdateDemoListOpening(
  name: string,
  hours: number,
): Promise<void> {
  await sql`
    update public.lists l
    set opens_at = l.opens_at - make_interval(hours => ${hours}),
      due_at = l.due_at - make_interval(hours => ${hours})
    where l.id = (
      select x.id from public.lists x
      where x.business_id = ${DEMO_RESTAURANT} and x.name = ${name}
      order by x.created_at desc
      limit 1)`;
}

/**
 * The demo restaurant's workers given "תיקון רשימות שנסגרו" (lists.fix,
 * L6b-2), or back on its default, without it. Written as the demo's seed
 * writes its rules, with no line to anyone and no row in the log, so the
 * lists specs leave the roles screen's own story alone; the off is the
 * cleanup.
 */
export async function setDemoWorkersFix(on: boolean): Promise<void> {
  await sql`delete from public.role_permissions
    where business_id = ${DEMO_RESTAURANT} and role = 'worker'
      and perm = 'lists.fix' and named_role is null`;
  if (on) {
    await sql`insert into public.role_permissions (business_id, role, perm, allowed)
      values (${DEMO_RESTAURANT}, 'worker', 'lists.fix', true)`;
  }
}

/**
 * Someone fixes an item of the demo restaurant's newest finished list of
 * this name in place, as their own screen would (`public.fix_list_item`,
 * L6b-1).
 */
export async function fixDemoListItem(
  phone: string,
  name: string,
  label: string,
  result: { [field: string]: string | number | boolean },
): Promise<void> {
  await sql`select public.fix_list_item(
    (select p.id from public.profiles p where p.phone = ${phone}),
    (select i.id from public.list_items i
      join public.lists l on l.id = i.list_id
      where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
        and i.label = ${label}
      order by l.created_at desc
      limit 1),
    ${sql.json(result)}::jsonb)`;
}

/**
 * Someone who runs the lists opens the demo restaurant's newest list of this
 * name again for everyone (`public.reopen_list`), from another screen.
 */
export async function reopenDemoList(
  phone: string,
  name: string,
): Promise<void> {
  await sql`select public.reopen_list(
    (select p.id from public.profiles p where p.phone = ${phone}),
    (select l.id from public.lists l
      where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
      order by l.created_at desc
      limit 1))`;
}

export type DemoListClose = {
  status: string;
  /** Who finished it, by their phone. */
  finishedBy: string | null;
  /** Its last fix is after its finish (L6b-1). */
  fixed: boolean;
  /** Its history's rows marked fixed. */
  fixes: number;
  /** Its `lists.fix` rows in the log. */
  logged: number;
  /** The lines the lists wrote about it, any kind, to anyone. */
  lines: number;
};

/**
 * How the demo restaurant's newest list of this name is closed, and what a
 * fix of it left (L6b-1): who finished it, whether it reads as fixed, its
 * fixed history rows and log rows, and every line written about it.
 */
export async function demoListClose(
  name: string,
): Promise<DemoListClose | null> {
  const [row] = await sql<DemoListClose[]>`
    select l.status,
      '+' || ltrim(p.phone, '+') as "finishedBy",
      coalesce(l.fixed_at > l.finished_at, false) as fixed,
      (select count(*)::int from public.list_item_changes c
        where c.list_id = l.id and c.fixed) as fixes,
      (select count(*)::int from public.audit_log a
        where a.business_id = l.business_id and a.action = 'lists.fix'
          and a.details ->> 'list' = l.id::text) as logged,
      (select count(*)::int from public.notifications n
        where n.business_id = l.business_id and n.kind like 'lists.%'
          and n.params ->> 'name' = l.name) as lines
    from public.lists l
    left join public.profiles p on p.id = l.finished_by
    where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
    order by l.created_at desc
    limit 1`;
  return row ?? null;
}

/** Who is in a demo restaurant department, by its name: their phones. */
export async function demoDepartmentPhones(name: string): Promise<string[]> {
  const rows = await sql<{ phone: string }[]>`
    select '+' || ltrim(p.phone, '+') as phone
    from public.department_members dm
    join public.departments d on d.id = dm.department_id
    join public.profiles p on p.id = dm.user_id
    where d.business_id = ${DEMO_RESTAURANT} and d.name = ${name}
      and d.archived_at is null
    order by p.phone`;
  return rows.map((row) => row.phone);
}

/** The demo restaurant's live departments, in order. */
export async function demoDepartmentNames(): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    select name from public.departments
    where business_id = ${DEMO_RESTAURANT} and archived_at is null
    order by position, key`;
  return rows.map((row) => row.name);
}

export type DemoTemplate = {
  id: string;
  name: string;
  note: string | null;
  version: number;
  archived: boolean;
  recipient: string | null;
  items: {
    kind: string;
    label: string;
    required: boolean;
    min: number | null;
    max: number | null;
  }[];
};

/** The demo restaurant's list templates by name, removed ones too (L3). */
export async function demoTemplates(name: string): Promise<DemoTemplate[]> {
  return await sql<DemoTemplate[]>`
    select t.id, t.name, t.note, t.version, t.archived_at is not null as archived,
      t.recipient_kind as recipient,
      coalesce((
        select jsonb_agg(jsonb_build_object(
            'kind', i.kind, 'label', i.label, 'required', i.required,
            'min', i.min_value, 'max', i.max_value)
          order by i.position)
        from public.list_template_items i where i.template_id = t.id
      ), '[]'::jsonb) as items
    from public.list_templates t
    where t.business_id = ${DEMO_RESTAURANT} and t.name = ${name}
    order by t.created_at desc`;
}

/**
 * Someone else saves a demo template meanwhile: its version moves on, as
 * another screen's save would move it, so the next save from a screen that
 * read it before is refused (40001).
 */
export async function bumpDemoTemplate(id: string): Promise<void> {
  await sql`update public.list_templates
    set version = version + 1, note = 'נשמר במסך אחר'
    where id = ${id} and business_id = ${DEMO_RESTAURANT}`;
}

/** Removes for good the demo templates a test made, and the lists sent from them. */
export async function removeDemoTemplates(names: string[]): Promise<void> {
  await sql`delete from public.lists
    where business_id = ${DEMO_RESTAURANT} and name in ${sql(names)}`;
  await sql`delete from public.list_templates
    where business_id = ${DEMO_RESTAURANT} and name in ${sql(names)}`;
}

export type SentDemoList = {
  name: string;
  status: string;
  recipient: string;
  due: boolean;
  people: number;
  items: { kind: string; label: string }[];
};

/** How the demo restaurant's lists of this name were sent, newest first. */
export async function sentDemoLists(name: string): Promise<SentDemoList[]> {
  return await sql<SentDemoList[]>`
    select l.name, l.status, l.recipient_kind as recipient,
      l.due_at is not null as due,
      (select count(*)::int from public.list_people p where p.list_id = l.id) as people,
      coalesce((
        select jsonb_agg(jsonb_build_object('kind', i.kind, 'label', i.label)
          order by i.position)
        from public.list_items i where i.list_id = l.id
      ), '[]'::jsonb) as items
    from public.lists l
    where l.business_id = ${DEMO_RESTAURANT} and l.name = ${name}
    order by l.created_at desc`;
}

/** Removes a department a test added (archived, as the screen removes them). */
export async function archiveDemoDepartment(name: string): Promise<void> {
  await sql`update public.departments set archived_at = now()
    where business_id = ${DEMO_RESTAURANT} and name = ${name}
      and archived_at is null`;
}

/**
 * Removes one of the demo restaurant's own departments for a while, as the
 * screen removes one: its group closes (written by the trigger), and only
 * those who run the chat still read it. Returns what brings that same
 * department back, its group open again; call it in a `finally`, since
 * clearDemoChat leaves departments as they are.
 */
export async function closeDemoDepartment(
  name: string,
): Promise<() => Promise<void>> {
  const closed = await sql<{ id: string }[]>`
    update public.departments set archived_at = now()
    where business_id = ${DEMO_RESTAURANT} and name = ${name}
      and archived_at is null
    returning id`;
  const ids = closed.map((row) => row.id);
  return async () => {
    if (ids.length === 0) return;
    await sql`update public.departments set archived_at = null
      where id in ${sql(ids)}`;
  };
}

/** Renames a live demo restaurant department, as someone else's screen would. */
export async function renameDemoDepartment(
  from: string,
  to: string,
): Promise<void> {
  await sql`update public.departments set name = ${to}
    where business_id = ${DEMO_RESTAURANT} and name = ${from}
      and archived_at is null`;
}

const DEMO_SHOP = "00000000-0000-4000-b000-000000000002";
const SHOP_OWNER = "00000000-0000-4000-a000-000000000007";

/**
 * The month the demo shop's hours were seeded for (private.seed_demo_pay): the
 * month before its last reset, in its own time zone. The pay screens open on
 * last month only until the 10th, so every visit names this month instead. A
 * spec that let the next reset through (`allowDemoReset`) leaves no reset time:
 * the newest hours the reset wrote say it then.
 */
export async function seededPayMonth(
  business: "shop" | "restaurant" = "shop",
): Promise<string> {
  const id = business === "shop" ? DEMO_SHOP : DEMO_RESTAURANT;
  const [row] = await sql<{ month: string }[]>`
    select to_char(
      date_trunc('month', coalesce(d.reset_at,
        (select max(e.created_at) from public.time_entries e
         where e.business_id = d.business_id),
        now()) at time zone b.timezone) - interval '1 month',
      'YYYY-MM') as month
    from private.demo_businesses d
    join public.businesses b on b.id = d.business_id
    where d.business_id = ${id}`;
  if (!row) throw new Error(`The demo ${business} is missing`);
  return row.month;
}

/** A demo shop person's wage today, as the database has it (the latest day, then the latest set). */
export async function shopWageToday(
  userId: string,
): Promise<{ agorot: number; from: string } | null> {
  const [row] = await sql<{ agorot: number; from: string }[]>`
    select w.hourly_agorot as agorot, w.effective_from::text as "from"
    from public.member_wages w
    join public.businesses b on b.id = w.business_id
    where w.business_id = ${DEMO_SHOP} and w.user_id = ${userId}
      and w.effective_from <= (now() at time zone b.timezone)::date
    order by w.effective_from desc, w.set_at desc
    limit 1`;
  return row ?? null;
}

/**
 * The wages a spec set for a demo shop person since `since` go, so the shop
 * is as the seed left it for the next run. Wages are kept
 * (20261110000500_hourly_wages.sql): only a purge that names the business may
 * delete one, for this transaction. The log keeps its rows.
 */
export async function forgetShopWages(
  userId: string,
  since: Date,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_SHOP}, true)`;
    await tx`delete from public.member_wages
      where business_id = ${DEMO_SHOP} and user_id = ${userId}
        and set_at >= ${since}`;
  });
}

/** The first of this month in the demo shop's own days, `YYYY-MM-DD`. */
export async function shopFirstOfMonth(): Promise<string> {
  const [row] = await sql<{ day: string }[]>`
    select date_trunc('month', now() at time zone b.timezone)::date::text as day
    from public.businesses b where b.id = ${DEMO_SHOP}`;
  if (!row) throw new Error("The demo shop is missing");
  return row.day;
}

/**
 * Whether everyone in a role at the demo shop sees pay, as its owner switches
 * it, through the same database function the app uses. The shop starts with
 * its managers on.
 */
export async function setShopPayRole(
  role: "manager" | "worker",
  granted: boolean,
): Promise<void> {
  await sql`select public.set_role_permission(${SHOP_OWNER}, ${DEMO_SHOP},
    ${role}, 'clock.payroll', ${granted})`;
}

/**
 * A role the demo shop names itself (the roles plan's R11a), built on
 * workers, with `perms` switched on for it, through the database functions
 * its owner's screen uses. Nobody holds it, so the shop's people stay as the
 * seed has them; `removeShopNamedRole` takes it away after.
 */
export async function addShopNamedRole(
  name: string,
  perms: readonly string[],
): Promise<void> {
  const [role] = await sql<{ id: string }[]>`
    select public.create_business_role(${SHOP_OWNER}::uuid, ${DEMO_SHOP}::uuid,
      'worker', ${name}) as id`;
  if (!role) throw new Error(`Could not add ${name}`);
  for (const perm of perms) {
    await sql`select public.set_role_permission(${SHOP_OWNER}::uuid,
      ${DEMO_SHOP}::uuid, 'worker', ${perm}, true, ${role.id}::uuid)`;
  }
}

/**
 * The demo shop's roles by this name gone, archived or not, with their rules
 * and any view of the shop as one (a role goes only with its business in the
 * app; here the spec's own is deleted, so the next run adds it afresh).
 */
export async function removeShopNamedRole(name: string): Promise<void> {
  await sql`delete from public.business_roles
    where business_id = ${DEMO_SHOP} and name = ${name}`;
}

/** The roles the demo shop gives pay access to, in order. */
export async function shopPayRoles(): Promise<string[]> {
  const rows = await sql<{ role: string }[]>`
    select role::text as role from public.role_permissions
    where business_id = ${DEMO_SHOP} and perm = 'clock.payroll' and allowed
    order by role`;
  return rows.map((row) => row.role);
}

/** How many times the person's opening of the demo shop's pay screens was noted today. */
export async function shopPayViewsToday(phone: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log a
    join public.profiles p on p.id = a.actor_id
    join public.businesses b on b.id = a.business_id
    where a.business_id = ${DEMO_SHOP} and a.action = 'payroll.view'
      and p.phone = ${phone}
      and a.created_at >= date_trunc('day', now() at time zone b.timezone)
        at time zone b.timezone`;
  return row?.count ?? 0;
}

/** How many of the demo shop's log rows of `action` there are since `since`. */
export async function shopActivityActions(
  action: string,
  since: Date,
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${DEMO_SHOP} and action = ${action}
      and created_at >= ${since}`;
  return row?.count ?? 0;
}

export type ShopDetailsRow = {
  payroll_number: string | null;
  rest_day: number;
  hours_law: string;
  youth_until: string | null;
  compulsory_education: boolean;
};

/** A demo shop person's details for payroll as the database has them, or null without a row. */
export async function shopPayrollDetails(
  userId: string,
): Promise<ShopDetailsRow | null> {
  const [row] = await sql<ShopDetailsRow[]>`
    select payroll_number, rest_day, hours_law,
      youth_until::text as youth_until, compulsory_education
    from public.member_payroll_details
    where business_id = ${DEMO_SHOP} and user_id = ${userId}`;
  return row ?? null;
}

/**
 * A demo shop person's details back as they were before a spec changed them.
 * Details are kept (20261110000600_payroll_details.sql): nothing deletes a row
 * but a purge that names the business, for this transaction; the database's
 * owner may change one.
 */
export async function restoreShopPayrollDetails(
  userId: string,
  row: ShopDetailsRow | null,
): Promise<void> {
  if (row === null) {
    await sql.begin(async (tx) => {
      await tx`select set_config('ca.records_purge', ${DEMO_SHOP}, true)`;
      await tx`delete from public.member_payroll_details
        where business_id = ${DEMO_SHOP} and user_id = ${userId}`;
    });
    return;
  }
  await sql`
    update public.member_payroll_details
    set payroll_number = ${row.payroll_number}, rest_day = ${row.rest_day},
      hours_law = ${row.hours_law}, youth_until = ${row.youth_until}::date,
      compulsory_education = ${row.compulsory_education}
    where business_id = ${DEMO_SHOP} and user_id = ${userId}`;
}

export type ShopPeriodRow = {
  id: string;
  started_on: string;
  ended_on: string | null;
  last_paid_on: string | null;
  source: string;
};

/** A demo shop person's employment periods, oldest first. */
export async function shopPeriods(userId: string): Promise<ShopPeriodRow[]> {
  return await sql<ShopPeriodRow[]>`
    select id::text, started_on::text, ended_on::text, last_paid_on::text, source
    from public.employment_periods
    where business_id = ${DEMO_SHOP} and user_id = ${userId}
    order by started_on`;
}

/** A demo shop person's periods back as they were, under a purge of this transaction. */
export async function restoreShopPeriods(
  userId: string,
  rows: readonly ShopPeriodRow[],
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_SHOP}, true)`;
    await tx`delete from public.employment_periods
      where business_id = ${DEMO_SHOP} and user_id = ${userId}`;
    for (const row of rows) {
      await tx`insert into public.employment_periods
          (id, business_id, user_id, started_on, ended_on, last_paid_on, source)
        values (${row.id}, ${DEMO_SHOP}, ${userId}, ${row.started_on}::date,
          ${row.ended_on}::date, ${row.last_paid_on}::date, ${row.source})`;
    }
  });
}

/**
 * How many of the demo shop's staff now have no payroll number, owners
 * aside: what everyone's details for payroll count (closing the pilot, PR
 * 22), whoever another spec left in the shop.
 */
export async function shopStaffWithoutNumber(): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count
    from public.memberships m
    left join public.member_payroll_details d
      on d.business_id = m.business_id and d.user_id = m.user_id
    where m.business_id = ${DEMO_SHOP} and m.active
      and m.role in ('manager', 'worker') and d.payroll_number is null`;
  return row?.count ?? 0;
}

/** A demo restaurant person's payroll number as the database has it, or null. */
export async function restaurantPayrollNumber(
  userId: string,
): Promise<string | null> {
  const [row] = await sql<{ payroll_number: string | null }[]>`
    select payroll_number from public.member_payroll_details
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
  return row?.payroll_number ?? null;
}

/** The wages set for a demo restaurant person since `since`, oldest first. */
export async function restaurantWagesSince(
  userId: string,
  since: Date,
): Promise<{ agorot: number; from: string }[]> {
  return await sql<{ agorot: number; from: string }[]>`
    select hourly_agorot as agorot, effective_from::text as "from"
    from public.member_wages
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}
      and set_at >= ${since}
    order by set_at`;
}

/**
 * The wages a spec set for a demo restaurant person since `since` go, with
 * the line each told them (`pay.wage_set`), so the restaurant is as the
 * seed left it: its Yoav with no wage (supabase/seed.sql). Wages are kept:
 * only a purge that names the business may delete one, for this
 * transaction. The log keeps its rows.
 */
export async function forgetRestaurantWages(
  userId: string,
  since: Date,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.member_wages
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}
        and set_at >= ${since}`;
  });
  await sql`delete from public.notifications
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}
      and kind = 'pay.wage_set' and created_at >= ${since}`;
}

/** How many of the demo restaurant's log rows of `action` there are since `since`. */
export async function restaurantActivityActions(
  action: string,
  since: Date,
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${DEMO_RESTAURANT} and action = ${action}
      and created_at >= ${since}`;
  return row?.count ?? 0;
}

/** The details of the demo shop's log rows of `action` since `since`, oldest first. */
export async function shopActivityDetails(
  action: string,
  since: Date,
): Promise<Record<string, unknown>[]> {
  const rows = await sql<{ details: Record<string, unknown> }[]>`
    select details from public.audit_log
    where business_id = ${DEMO_SHOP} and action = ${action}
      and created_at >= ${since}
    order by id`;
  return rows.map((row) => row.details);
}

/** The demo shop's time-clock settings as stored, to put back after a spec changes them. */
export async function shopClockSettings(): Promise<Record<string, unknown>> {
  const rows = await sql<{ settings: Record<string, unknown> }[]>`
    select settings from public.business_modules
    where business_id = ${DEMO_SHOP} and module_key = 'time_clock'`;
  return rows[0]?.settings ?? {};
}

/**
 * Lays settings over the demo shop's time clock, as the team and its owner
 * switch them (payroll P7: `payEstimate`, `workersSeeEstimate`), or puts back
 * what `shopClockSettings` read with `replace`.
 */
export async function setShopClockSettings(
  settings: Record<string, unknown>,
  replace = false,
): Promise<void> {
  if (replace) {
    await sql`
      update public.business_modules
      set settings = ${sql.json(settings as never)}::jsonb
      where business_id = ${DEMO_SHOP} and module_key = 'time_clock'`;
    return;
  }
  await sql`
    update public.business_modules
    set settings = settings || ${sql.json(settings as never)}::jsonb
    where business_id = ${DEMO_SHOP} and module_key = 'time_clock'`;
}

const SHOP_MANAGER = "00000000-0000-4000-a000-000000000008";

/** A month (`YYYY-MM`) of the demo shop as payroll keeps it (payroll P9), or null when it was never closed. */
export async function shopPayrollMonth(month: string): Promise<{
  closedBy: string | null;
  reopenedAt: string | null;
  reopenReason: string | null;
} | null> {
  const [row] = await sql<
    {
      closedBy: string | null;
      reopenedAt: string | null;
      reopenReason: string | null;
    }[]
  >`
    select closed_by::text as "closedBy", reopened_at::text as "reopenedAt",
      reopen_reason as "reopenReason"
    from public.payroll_months
    where business_id = ${DEMO_SHOP} and month = ${`${month}-01`}::date`;
  return row ?? null;
}

/**
 * The demo shop's month open again, as its owner would reopen it, when a
 * spec left it closed: the next spec sets wages in it.
 */
export async function reopenShopMonth(month: string): Promise<void> {
  await sql`
    select public.reopen_payroll_month(${SHOP_OWNER}, ${DEMO_SHOP},
      ${`${month}-01`}::date, 'e2e clean-up')
    where exists (
      select 1 from public.payroll_months
      where business_id = ${DEMO_SHOP} and month = ${`${month}-01`}::date
        and reopened_at is null
    )`;
}

/**
 * The demo shop's manager corrects a shift of `month` that ended, half an
 * hour later, through the database function the app uses: Roni's first one.
 * Returns the log row's `closed_month`, null when it names none.
 */
export async function correctShopShift(month: string): Promise<string | null> {
  const [entry] = await sql<{ id: string; clock_in: Date; clock_out: Date }[]>`
    select e.id, e.clock_in, e.clock_out
    from public.time_entries e
    join public.businesses b on b.id = e.business_id
    where e.business_id = ${DEMO_SHOP}
      and e.user_id = '00000000-0000-4000-a000-000000000012'
      and e.clock_out is not null
      and to_char(e.clock_in at time zone b.timezone, 'YYYY-MM') = ${month}
    order by e.clock_in
    limit 1`;
  if (!entry) throw new Error(`Roni has no shift in ${month}`);
  await sql`
    select public.correct_time_entry(${SHOP_MANAGER}, ${entry.id},
      ${entry.clock_in}::timestamptz,
      ${new Date(entry.clock_out.getTime() + 30 * 60_000)}::timestamptz,
      'e2e: stayed to close')`;
  const [row] = await sql<{ closed: string | null }[]>`
    select details ->> 'closed_month' as closed from public.audit_log
    where business_id = ${DEMO_SHOP} and action = 'clock.correct'
      and details ->> 'entry' = ${entry.id}
    order by id desc limit 1`;
  return row?.closed ?? null;
}

/**
 * The demo shop's manager cancels a shift of `month` with why, through the
 * database function the person's page calls (public.cancel_time_entry): Roni's
 * last one, which `correctShopShift` leaves alone. Returns the log row's
 * `closed_month`, null when it names none.
 */
export async function cancelShopShift(
  month: string,
  reason: string,
): Promise<string | null> {
  const [entry] = await sql<{ id: string }[]>`
    select e.id
    from public.time_entries e
    join public.businesses b on b.id = e.business_id
    where e.business_id = ${DEMO_SHOP}
      and e.user_id = '00000000-0000-4000-a000-000000000012'
      and e.clock_out is not null
      and e.cancelled_at is null
      and to_char(e.clock_in at time zone b.timezone, 'YYYY-MM') = ${month}
    order by e.clock_in desc
    limit 1`;
  if (!entry) throw new Error(`Roni has no shift in ${month}`);
  await sql`select public.cancel_time_entry(${SHOP_MANAGER}, ${entry.id},
    ${reason})`;
  const [row] = await sql<{ closed: string | null }[]>`
    select details ->> 'closed_month' as closed from public.audit_log
    where business_id = ${DEMO_SHOP} and action = 'clock.cancel'
      and details ->> 'entry' = ${entry.id}
    order by id desc limit 1`;
  return row?.closed ?? null;
}

/** How many of the demo shop's lines of `kind` the person has, unread or not. */
export async function shopLines(phone: string, kind: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.notifications n
    join public.profiles p on p.id = n.user_id
    where n.business_id = ${DEMO_SHOP} and n.kind = ${kind}
      and p.phone = ${phone}`;
  return row?.count ?? 0;
}

/**
 * When the person's newest line of `kind` in the demo shop was written, or
 * null before any: a line kept once per month (`pay.after_close`) is written
 * again in its place, so this moves while their count stays.
 */
export async function shopLineAt(
  phone: string,
  kind: string,
): Promise<Date | null> {
  const [row] = await sql<{ at: Date | null }[]>`
    select max(n.created_at) as at from public.notifications n
    join public.profiles p on p.id = n.user_id
    where n.business_id = ${DEMO_SHOP} and n.kind = ${kind}
      and p.phone = ${phone}`;
  return row?.at ?? null;
}

/*
 * Lists' times (L4). The minute job is off locally and in CI, and the local
 * demo's reset opens no scheduled list (only a hosted definition says
 * "scheduledLists": true), so a test opens them itself with `tickLists`, at
 * the time it chooses.
 */

/**
 * A template of a test's own at the demo restaurant, for its kitchen: a
 * fridge reading from 0 to 5 °C and a check. Its id. `removeDemoTemplates`
 * takes it away with its times and lists.
 */
export async function makeDemoTemplate(name: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into public.list_templates (
      business_id, name, recipient_kind, recipient_department, position
    )
    select ${DEMO_RESTAURANT}, ${name}, 'department', d.id, 99
    from public.departments d
    where d.business_id = ${DEMO_RESTAURANT} and d.key = 'kitchen'
    returning id`;
  if (!row) throw new Error("The demo restaurant has no kitchen");
  await sql`
    insert into public.list_template_items (
      template_id, business_id, position, kind, label, unit, min_value, max_value
    )
    values
      (${row.id}, ${DEMO_RESTAURANT}, 0, 'number', 'מקרר', '°C', 0, 5),
      (${row.id}, ${DEMO_RESTAURANT}, 1, 'check', 'ניקוי', null, null, null)`;
  return row.id;
}

/** How many times a demo template has. */
export async function demoScheduleCount(templateId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.list_schedules
    where template_id = ${templateId}`;
  return row?.count ?? 0;
}

/**
 * A template's times as old as a business's that had them all along (a day
 * old, counting from yesterday), so a time already gone by today opens when
 * ticked.
 */
export async function ageDemoSchedules(templateId: string): Promise<void> {
  await sql`
    update public.list_schedules
    set created_at = created_at - interval '1 day',
      opens_from = opens_from - interval '1 day',
      starts_on = starts_on - 1
    where template_id = ${templateId}`;
}

/**
 * Pauses every other time of the demo restaurant, so a tick opens only the
 * test's own lists whatever the hour. The ids it paused, for `resumeDemoSchedules`.
 */
export async function pauseOtherDemoSchedules(
  templateId: string,
): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`
    update public.list_schedules set active = false
    where business_id = ${DEMO_RESTAURANT} and template_id <> ${templateId}
      and active
    returning id`;
  return rows.map((row) => row.id);
}

export async function resumeDemoSchedules(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await sql`update public.list_schedules set active = true where id in ${sql(ids)}`;
}

/** What the minute job does, for the demo restaurant, now or at `at`. How many lists it opened. */
export async function tickLists(at: Date = new Date()): Promise<number> {
  const [row] = await sql<{ opened: number }[]>`
    select private.lists_tick(${at}::timestamptz, ${DEMO_RESTAURANT}::uuid) as opened`;
  return row?.opened ?? 0;
}

export type ScheduledDemoList = {
  id: string;
  status: string;
  late: boolean;
  reminded: boolean;
};

/** The lists a demo template's times opened, newest first. */
export async function scheduledDemoLists(
  templateId: string,
): Promise<ScheduledDemoList[]> {
  return await sql<ScheduledDemoList[]>`
    select l.id, l.status, l.late_at is not null as late,
      l.reminded_at is not null as reminded
    from public.lists l
    where l.business_id = ${DEMO_RESTAURANT} and l.template_id = ${templateId}
      and l.origin = 'scheduled'
    order by l.opens_at desc`;
}

/** How many of the demo restaurant's lines of `kind` name a list of this name. */
export async function demoListLines(
  kind: string,
  name: string,
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.notifications n
    where n.business_id = ${DEMO_RESTAURANT} and n.kind = ${kind}
      and n.params ->> 'name' = ${name}`;
  return row?.count ?? 0;
}

/*
 * Between departments (L5), in the demo shop: its floor asks the stock for
 * what it needs (the template's order, "הזמנה מהמחסן"), the stock gives and
 * passes it back. The restaurant's lists stay as the other specs left them.
 */

/**
 * The demo shop's lists as its reset leaves them: every list gone with its
 * lines, and the example lists sent again, the floor's order among them,
 * waiting at the stock with its first item given.
 */
export async function resetShopLists(): Promise<void> {
  await sql`delete from public.lists where business_id = ${DEMO_SHOP}`;
  await sql`delete from public.notifications
    where business_id = ${DEMO_SHOP} and kind like 'lists.%'`;
  await sql`select private.seed_demo_lists(${DEMO_SHOP})`;
}

/** None of the demo shop's lists or their lines, for a test that sends its own. */
export async function clearShopLists(): Promise<void> {
  await sql`delete from public.lists where business_id = ${DEMO_SHOP}`;
  await sql`delete from public.notifications
    where business_id = ${DEMO_SHOP} and kind like 'lists.%'`;
}

/**
 * The demo shop's live template `name`, sent by Omer, its manager, to every
 * worker by their role: someone who holds it by that alone no longer reads it
 * once they pass it on. Its id.
 */
export async function sendShopListToWorkers(name: string): Promise<string> {
  const [row] = await sql<{ id: string | null }[]>`
    select public.send_list(${SHOP_MANAGER}::uuid, ${DEMO_SHOP}::uuid,
      jsonb_build_object(
        'template', t.id,
        'recipient', jsonb_build_object('kind', 'role', 'role', 'worker')
      )) as id
    from public.list_templates t
    where t.business_id = ${DEMO_SHOP} and t.name = ${name}
      and t.archived_at is null
    limit 1`;
  if (!row?.id) throw new Error(`The demo shop has no template ${name}`);
  return row.id;
}

export type ShopList = {
  status: string;
  /** The department holding it, by name; null when a person, a shift or a role does. */
  holder: string | null;
  items: {
    label: string;
    requested: number | null;
    given: number | null;
    comment: string | null;
  }[];
  passes: { from: string | null; to: string; note: string | null }[];
};

/** One of the demo shop's lists, with its items in order and its passes. */
export async function shopList(id: string): Promise<ShopList | null> {
  const [row] = await sql<ShopList[]>`
    select l.status,
      (select d.name from public.departments d where d.id = l.recipient_department) as holder,
      coalesce((
        select jsonb_agg(jsonb_build_object('label', i.label, 'requested', i.requested,
            'given', i.given, 'comment', i.comment) order by i.position)
        from public.list_items i where i.list_id = l.id
      ), '[]'::jsonb) as items,
      coalesce((
        select jsonb_agg(jsonb_build_object(
            'from', (select d.name from public.departments d where d.id = p.from_department),
            'to', (select d.name from public.departments d where d.id = p.to_department),
            'note', p.note) order by p.passed_at)
        from public.list_passes p where p.list_id = l.id
      ), '[]'::jsonb) as passes
    from public.lists l
    where l.business_id = ${DEMO_SHOP} and l.id = ${id}`;
  return row ?? null;
}

/** Who in the demo shop has a line of `kind` about this list: their ids, in order. */
export async function shopListLines(
  kind: string,
  listId: string,
): Promise<string[]> {
  const rows = await sql<{ user_id: string }[]>`
    select n.user_id from public.notifications n
    where n.business_id = ${DEMO_SHOP} and n.kind = ${kind}
      and n.params ->> 'list' = ${listId}
    order by n.user_id`;
  return rows.map((row) => row.user_id);
}

const RESTAURANT_MANAGER = "00000000-0000-4000-a000-000000000002";
const NOA_ID = "00000000-0000-4000-a000-000000000003";
const TAMAR_ID = "00000000-0000-4000-a000-000000000010";

/**
 * A list with one photo item (L6), typed now and sent by the business's
 * manager to one person: Noa in the demo restaurant, which takes photos
 * ("photos": true in supabase/seed.sql), or Tamar in the demo shop, which
 * takes none. Its id.
 */
export async function sendPhotoList(
  business: "restaurant" | "shop",
  name: string,
  label: string,
): Promise<string> {
  const [sender, place, person] =
    business === "restaurant"
      ? [RESTAURANT_MANAGER, DEMO_RESTAURANT, NOA_ID]
      : [SHOP_MANAGER, DEMO_SHOP, TAMAR_ID];
  const list = {
    name,
    items: [{ kind: "photo", label }],
    recipient: { kind: "person", user: person },
  };
  const [row] = await sql<{ id: string | null }[]>`
    select public.send_list(${sender}::uuid, ${place}::uuid,
      ${sql.json(list)}::jsonb) as id`;
  if (!row?.id) throw new Error(`No photo list was sent in the ${business}`);
  return row.id;
}

/** The photo a list's first photo item points at now, as the database keeps it. */
export async function photoListPath(listId: string): Promise<string | null> {
  const [row] = await sql<{ photo_path: string | null }[]>`
    select i.photo_path from public.list_items i
    where i.list_id = ${listId} and i.kind = 'photo'
    order by i.position limit 1`;
  return row?.photo_path ?? null;
}

/**
 * Makes a list's photo as old as if it was taken `days` days ago, for the
 * daily clean-up (L6, `public.expired_list_photos`) to find once that is past
 * the days its business keeps photos.
 */
export async function agePhotoList(
  listId: string,
  days: number,
): Promise<void> {
  await sql`update public.list_items
    set done_at = now() - make_interval(days => ${days}::integer)
    where list_id = ${listId} and kind = 'photo' and photo_path is not null`;
}

/** Whether the daily clean-up removed a list's first photo: its item says so. */
export async function photoListRemoved(listId: string): Promise<boolean> {
  const [row] = await sql<{ removed: boolean }[]>`
    select i.photo_removed_at is not null as removed from public.list_items i
    where i.list_id = ${listId} and i.kind = 'photo'
    order by i.position limit 1`;
  return row?.removed ?? false;
}

/**
 * Removes the photo lists a test sent, in both demo businesses. Their files,
 * if any are left, are the local Storage's, unread by anyone.
 */
export async function removePhotoLists(name: string): Promise<void> {
  await sql`delete from public.lists
    where business_id in (${DEMO_RESTAURANT}, ${DEMO_SHOP}) and name = ${name}`;
  await sql`delete from public.notifications
    where business_id in (${DEMO_RESTAURANT}, ${DEMO_SHOP})
      and kind like 'lists.%' and params ->> 'name' = ${name}`;
}

/**
 * The demo restaurant's lines of a kind about a list by name, and how many
 * people they went to: other specs may give the restaurant another manager
 * while this one runs, so a spec checks one line each, not a fixed count.
 */
export async function demoListLineSpread(
  kind: string,
  name: string,
): Promise<{ lines: number; people: number }> {
  const [row] = await sql<{ lines: number; people: number }[]>`
    select count(*)::int as lines, count(distinct n.user_id)::int as people
    from public.notifications n
    where n.business_id = ${DEMO_RESTAURANT} and n.kind = ${kind}
      and n.params ->> 'name' = ${name}`;
  return row ?? { lines: 0, people: 0 };
}

/*
 * Chat (C2). The demo's conversations are written by its reset
 * (private.seed_demo_chat): in the restaurant, Uri's thanks and Shiran's two
 * morning messages (read by Noa and Yoav) in the whole team's group, Noa's
 * message and Shiran's answer in the kitchen, and Shiran's
 * private chat with Noa (her question read, Noa's answer not yet); the same
 * shape in the shop with Michal, Omer, Tamar, Itai and the checkout. A spec
 * that writes puts them back first and after, and never counts what another
 * spec may add.
 */

type DemoChatBusiness = "restaurant" | "shop";

const chatBusiness = (business: DemoChatBusiness) =>
  business === "shop" ? DEMO_SHOP : DEMO_RESTAURANT;

/**
 * A demo business's chats as its reset leaves them: every message (with its
 * confirmations), read mark, private chat and chat line gone, then the demo's
 * own conversations written again by the function the reset ends with.
 * `notices` also forgets who read chat's notice, so a first visit shows it.
 */
export async function clearDemoChat(
  business: DemoChatBusiness = "restaurant",
  { notices = false }: { notices?: boolean } = {},
): Promise<void> {
  const id = chatBusiness(business);
  await sql`delete from public.chat_messages where business_id = ${id}`;
  await sql`delete from public.chat_reads where business_id = ${id}`;
  await sql`delete from public.chat_conversations
    where business_id = ${id} and kind = 'direct'`;
  await sql`update public.chat_conversations
    set last_message_at = null, changed_at = now()
    where business_id = ${id}`;
  await sql`delete from public.notifications
    where business_id = ${id} and kind like 'chat.%'`;
  if (notices) {
    await sql`delete from public.chat_notices where business_id = ${id}`;
  }
  await sql`select private.seed_demo_chat(${id}::uuid)`;
}

/**
 * A message in a demo business's team group from before its people came onto
 * the staff (40 days ago; the seed moves them a month back), as its first
 * manager wrote it: management reads it, and nobody who joined after it
 * does. Kept until the next clearDemoChat.
 */
export async function demoOldTeamMessage(
  words: string,
  business: DemoChatBusiness = "restaurant",
): Promise<void> {
  await sql`insert into public.chat_messages
      (business_id, conversation_id, author_id, draft_id, body, created_at, seeded)
    select c.business_id, c.id, m.user_id, gen_random_uuid(), ${words},
      now() - interval '40 days', true
    from public.chat_conversations c
    join public.memberships m
      on m.business_id = c.business_id and m.role = 'manager' and m.active
    where c.business_id = ${chatBusiness(business)} and c.kind = 'team'
    order by m.created_at
    limit 1`;
}

/** The person (by phone, E.164) read chat's notice, as "הבנתי" keeps it. */
export async function seeDemoChatNotice(
  phone: string,
  business: DemoChatBusiness = "restaurant",
): Promise<void> {
  await sql`insert into public.chat_notices (business_id, user_id)
    select m.business_id, m.user_id from public.memberships m
    join public.profiles p on p.id = m.user_id
    where m.business_id = ${chatBusiness(business)} and p.phone = ${phone}
    on conflict (business_id, user_id) do nothing`;
}

export type DemoChat =
  | { kind: "team" }
  /** A department's group, by the department's name. */
  | { kind: "department"; name: string }
  /** Two people's private chat, by their phones (E.164). */
  | { kind: "direct"; between: [string, string] };

/** A demo business's conversation's id, for its address; null when there is none. */
export async function demoConversation(
  which: DemoChat,
  business: DemoChatBusiness = "restaurant",
): Promise<string | null> {
  const id = chatBusiness(business);
  if (which.kind === "team") {
    const [row] = await sql<{ id: string }[]>`
      select c.id from public.chat_conversations c
      where c.business_id = ${id} and c.kind = 'team'`;
    return row?.id ?? null;
  }
  if (which.kind === "department") {
    const [row] = await sql<{ id: string }[]>`
      select c.id from public.chat_conversations c
      join public.departments d on d.id = c.department_id
      where c.business_id = ${id} and c.kind = 'department'
        and d.name = ${which.name} and d.archived_at is null`;
    return row?.id ?? null;
  }
  const [one, two] = which.between;
  const [row] = await sql<{ id: string }[]>`
    select c.id from public.chat_conversations c
    join public.profiles a on a.id = c.person_a
    join public.profiles b on b.id = c.person_b
    where c.business_id = ${id} and c.kind = 'direct'
      and ((a.phone = ${one} and b.phone = ${two})
        or (a.phone = ${two} and b.phone = ${one}))`;
  return row?.id ?? null;
}

export type DemoChatLine = {
  kind: string;
  conversation: string | null;
  /** How many messages wait, for a chat's own line; null for an announcement. */
  count: number | null;
  read: boolean;
  /** none, queued, sending, sent, skipped… (a demo business never queues). */
  pushState: string;
};

/** The person's chat lines in a demo business (by phone, E.164), newest first. */
export async function demoChatLines(
  phone: string,
  business: DemoChatBusiness = "restaurant",
): Promise<DemoChatLine[]> {
  return await sql<DemoChatLine[]>`
    select n.kind, n.params ->> 'conversation' as conversation,
      (n.params ->> 'count')::int as count,
      n.read_at is not null as read,
      n.push_state as "pushState"
    from public.notifications n
    join public.profiles p on p.id = n.user_id
    where n.business_id = ${chatBusiness(business)} and p.phone = ${phone}
      and n.kind like 'chat.%'
    order by n.created_at desc, n.id`;
}

/*
 * Announcements, removing and muting (C3). The reset's seed pins Shiran's
 * 08:10 line in the restaurant's whole team's group as an announcement, which
 * Noa and Yoav confirmed; clearDemoChat puts it back. The log keeps every
 * chat.remove and chat.restore (it is append-only), so a spec counts its own
 * from when it started.
 */

/**
 * How many people a demo business's conversation has now, as the database
 * counts them (private.chat_members): an announcement there asks every one of
 * them but its author for "קראתי".
 */
export async function demoChatMembers(conversation: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select cardinality(private.chat_members(${conversation}::uuid))::int as count`;
  return row?.count ?? 0;
}

/**
 * Whether the person (by phone, E.164) read the conversation up to its newest
 * message, as the open screen marks it (public.read_chat).
 */
export async function demoChatRead(
  phone: string,
  conversation: string,
): Promise<boolean> {
  const [row] = await sql<{ read: boolean }[]>`
    select coalesce(r.read_at >= c.last_message_at, false) as read
    from public.chat_conversations c
    join public.chat_reads r on r.conversation_id = c.id
    join public.profiles p on p.id = r.user_id
    where c.id = ${conversation} and p.phone = ${phone}`;
  return row?.read ?? false;
}

/** Whether the person (by phone, E.164) muted the conversation. */
export async function demoChatMuted(
  phone: string,
  conversation: string,
): Promise<boolean> {
  const [row] = await sql<{ muted: boolean }[]>`
    select r.muted from public.chat_reads r
    join public.profiles p on p.id = r.user_id
    where r.conversation_id = ${conversation} and p.phone = ${phone}`;
  return row?.muted ?? false;
}

/**
 * How many rows about chats (chat.*) the person (by phone, E.164) wrote to a
 * demo business's log since `since`: removing one's own message writes none.
 */
export async function demoChatLogBy(
  phone: string,
  since: Date,
  business: DemoChatBusiness = "restaurant",
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log a
    join public.profiles p on p.id = a.actor_id
    where a.business_id = ${chatBusiness(business)} and p.phone = ${phone}
      and a.action like 'chat.%' and a.created_at >= ${since}`;
  return row?.count ?? 0;
}

/** Thrown to take back what demoChatPushStates wrote. */
class TakenBack extends Error {}

/**
 * What a message from `from` in a demo restaurant conversation would queue
 * for each of `to`'s phones, were the restaurant a business whose lines reach
 * phones and each of them had one: `push_state` of each one's line about the
 * conversation, by phone (E.164). A demo business never queues
 * (private.push_business_ok), so demoChatLines says "none" there muted or
 * not; this asks the database what the mute decides, inside a transaction it
 * takes back: the restaurant off the demo list for that moment, a device for
 * each of `to`, and the message sent through public.send_chat_message, as the
 * app sends it. Nothing of it stays: no message, device, line or change to
 * the demo.
 */
export async function demoChatPushStates(
  conversation: string,
  from: string,
  to: string[],
): Promise<Record<string, string>> {
  let states: Record<string, string> = {};
  try {
    await sql.begin(async (tx) => {
      await tx`delete from private.demo_businesses
        where business_id = ${DEMO_RESTAURANT}`;
      await tx`insert into public.push_subscriptions
          (user_id, endpoint, endpoint_hash, p256dh, auth_secret)
        select p.id, 'https://push.invalid/e2e-chat-' || p.id::text,
          md5('e2e-chat-a-' || p.id::text) || md5('e2e-chat-b-' || p.id::text),
          'BOr8a4N2Qbv1dDdEh5a3X9nTq0wKcY6UoL1mZpR4sVf8gJ2kHtE7yWiAxC3uNbQ5lMzO9vP0rS6eTgIjFhDwKy0',
          'aW5zdGFudC1hdXRoLWtleQ'
        from public.profiles p where p.phone in ${tx(to)}`;
      const sent = await tx`select public.send_chat_message(
          p.id, ${DEMO_RESTAURANT}::uuid, gen_random_uuid(),
          'הודעה לבדיקה, שלא נשמרת'::text, ${conversation}::uuid)
        from public.profiles p where p.phone = ${from}`;
      if (sent.length !== 1) throw new Error(`No one at ${from}`);
      const rows = await tx<{ phone: string; state: string }[]>`
        select p.phone, n.push_state as state from public.notifications n
        join public.profiles p on p.id = n.user_id
        where n.business_id = ${DEMO_RESTAURANT}
          and n.dedupe_key = ${`chat.${conversation}`}
          and p.phone in ${tx(to)}`;
      states = Object.fromEntries(rows.map((r) => [r.phone, r.state]));
      throw new TakenBack();
    });
  } catch (error) {
    if (!(error instanceof TakenBack)) throw error;
  }
  return states;
}

/*
 * Pictures in chat (C4, supabase/migrations/20261111000500_chat_files.sql).
 * The demo restaurant takes them for these tests ("chatFiles": true in
 * supabase/seed.sql); the demo shop takes none, like the hosted demo
 * businesses. SQL reads Storage's rows but never removes its files: a spec
 * that sends a picture ages it and runs the clean-up (/cron/chat-files), which
 * removes it through Storage.
 */

/** A message's picture, as the database keeps it. */
export type DemoChatFile = {
  message: string;
  filePath: string;
  thumbPath: string;
  /** The picture and its thumbnail together, as reserved. */
  fileSize: number;
  removed: boolean;
};

/** The newest picture in a demo restaurant conversation sent with these words. */
export async function demoChatFile(
  conversation: string,
  words: string,
): Promise<DemoChatFile | null> {
  const [row] = await sql<DemoChatFile[]>`
    select m.id as message, m.file_path as "filePath",
      m.thumb_path as "thumbPath", m.file_size as "fileSize",
      m.file_removed_at is not null as removed
    from public.chat_messages m
    where m.business_id = ${DEMO_RESTAURANT}
      and m.conversation_id = ${conversation}
      and m.body = ${words} and m.file_kind = 'image'
    order by m.created_at desc limit 1`;
  return row ?? null;
}

/** What Storage keeps of chat files, by path: their sizes and types. */
export async function chatFileObjects(
  paths: string[],
): Promise<{ name: string; size: number; type: string }[]> {
  if (paths.length === 0) return [];
  return await sql<{ name: string; size: number; type: string }[]>`
    select o.name, (o.metadata ->> 'size')::int as size,
      o.metadata ->> 'mimetype' as type
    from storage.objects o
    where o.bucket_id = 'chat-files' and o.name in ${sql(paths)}
    order by o.name`;
}

/**
 * Makes a chat message's picture as old as if it was sent `days` days ago,
 * its message and both files in Storage, for the clean-up to find once that
 * is past the days its business keeps files (`public.expired_files`; 90 by
 * default).
 */
export async function ageChatFile(
  message: string,
  days: number,
): Promise<void> {
  await sql`update storage.objects o
    set created_at = now() - make_interval(days => ${days}::integer)
    from public.chat_messages m
    where m.id = ${message} and o.bucket_id = 'chat-files'
      and o.name in (m.file_path, m.thumb_path)`;
  await sql`update public.chat_messages
    set created_at = now() - make_interval(days => ${days}::integer)
    where id = ${message}`;
}

/** Whether the clean-up removed a chat message's picture: the message says so. */
export async function chatFileRemoved(message: string): Promise<boolean> {
  const [row] = await sql<{ removed: boolean }[]>`
    select m.file_removed_at is not null as removed
    from public.chat_messages m where m.id = ${message}`;
  return row?.removed ?? false;
}

/**
 * The pictures the demo restaurant's messages still hold with words that
 * start so: what a spec sent and hasn't had removed yet.
 */
export async function demoChatFilesLeft(prefix: string): Promise<string[]> {
  const rows = await sql<{ message: string }[]>`
    select m.id as message from public.chat_messages m
    where m.business_id = ${DEMO_RESTAURANT} and m.file_path is not null
      and m.file_removed_at is null and starts_with(m.body, ${prefix})`;
  return rows.map((row) => row.message);
}

/*
 * PDFs in chat (C5, supabase/migrations/20261111000600_chat_pdfs.sql): the
 * browser puts one in Storage itself through a signed upload for the path the
 * server reserved (private.file_uploads), and the server sends it once it read
 * its start. As for pictures, SQL reads Storage's rows and never removes its
 * files.
 */

/** A message's PDF, as the database keeps it. */
export type DemoChatPdf = {
  message: string;
  filePath: string;
  fileName: string | null;
  fileSize: number;
  body: string | null;
};

/** The newest PDF in a demo restaurant conversation kept with this name. */
export async function demoChatPdf(
  conversation: string,
  name: string,
): Promise<DemoChatPdf | null> {
  const [row] = await sql<DemoChatPdf[]>`
    select m.id as message, m.file_path as "filePath",
      m.file_name as "fileName", m.file_size as "fileSize", m.body
    from public.chat_messages m
    where m.business_id = ${DEMO_RESTAURANT}
      and m.conversation_id = ${conversation}
      and m.file_kind = 'pdf' and m.file_name = ${name}
    order by m.created_at desc limit 1`;
  return row ?? null;
}

/**
 * The PDF places the person (by phone, E.164) reserved in the demo
 * restaurant, newest first: where the browser was to put each, whether a
 * message holds it, and the name it was reserved with.
 */
export async function demoPdfPlaces(
  phone: string,
): Promise<{ path: string; used: boolean; name: string | null }[]> {
  return await sql<{ path: string; used: boolean; name: string | null }[]>`
    select u.path, u.used_at is not null as used, u.file_name as name
    from private.file_uploads u
    join public.profiles p on p.id = u.owner_id
    where u.business_id = ${DEMO_RESTAURANT} and p.phone = ${phone}
      and u.file_kind = 'pdf'
    order by u.created_at desc`;
}

/**
 * `count` PDF places of 10 MiB the person (by phone, E.164) reserves in the
 * demo restaurant for their private chat with `to`, through
 * public.reserve_chat_upload, as starting a PDF does, and nothing put in
 * them: each counts 10 MiB of their own PDFs of the last 10 minutes
 * (20261127000300_files_server_only.sql). Returns the reservations, for
 * `ageDemoPdfPlaces` and `removeDemoPdfPlaces`.
 */
export async function reserveDemoPdfPlaces(
  phone: string,
  to: string,
  count: number,
): Promise<string[]> {
  const uploads: string[] = [];
  for (let n = 1; n <= count; n += 1) {
    const [row] = await sql<{ upload: string | null }[]>`
      select public.reserve_chat_upload(
        (select p.id from public.profiles p where p.phone = ${phone}),
        ${DEMO_RESTAURANT}::uuid, 'pdf', 'application/pdf', 10485760, null,
        (select p.id from public.profiles p where p.phone = ${to}),
        ${`place ${n}.pdf`}
      ) ->> 'upload' as upload`;
    if (row?.upload) uploads.push(row.upload);
  }
  return uploads;
}

/** Makes PDF places as old as if they were reserved `minutes` minutes before. */
export async function ageDemoPdfPlaces(
  uploads: string[],
  minutes: number,
): Promise<void> {
  if (uploads.length === 0) return;
  await sql`update private.file_uploads
    set created_at = created_at - make_interval(mins => ${minutes}::integer)
    where id in ${sql(uploads)}`;
}

/** Lets go of PDF places nothing was put in, rows and all. */
export async function removeDemoPdfPlaces(uploads: string[]): Promise<void> {
  if (uploads.length === 0) return;
  await sql`delete from private.file_uploads
    where id in ${sql(uploads)} and used_at is null`;
}

/*
 * Official documents (chat C6, C7; 20261111000700_documents.sql). Nothing
 * deletes a document but a purge that names its business, so a spec takes
 * its own away: their files first, through the clean-up (/cron/chat-files,
 * once their removal's 10 minutes are made to be over), then their rows,
 * lines and log rows, inside a transaction that names the business
 * (`ca.records_purge`). SQL reads Storage's rows and never removes its files.
 * A demo document's title is its category's words, so a spec finds its own
 * by when they were sent and by whom.
 */

/** A demo business's document, as the database keeps it. */
export type DemoDocument = {
  id: string;
  direction: "to_people" | "from_person";
  category: string;
  /** Its sender's phone (E.164). */
  author: string | null;
  filePath: string | null;
  fileKind: string | null;
  sample: string | null;
  openedAt: Date | null;
  removedAt: Date | null;
  removedReason: string | null;
};

/** The documents the person (by phone, E.164) sent in a demo business since `since`, newest first. */
export async function demoDocumentsBy(
  phone: string,
  since: Date,
  business: DemoChatBusiness = "restaurant",
): Promise<DemoDocument[]> {
  return await sql<DemoDocument[]>`
    select d.id, d.direction, d.category, p.phone as author,
      d.file_path as "filePath", d.file_kind as "fileKind", d.sample,
      d.opened_at as "openedAt", d.removed_at as "removedAt",
      d.removed_reason as "removedReason"
    from public.documents d
    join public.profiles p on p.id = d.author_id
    where d.business_id = ${chatBusiness(business)} and p.phone = ${phone}
      and d.sent_at >= ${since}
    order by d.sent_at desc`;
}

/**
 * How many are on a business's staff now but `person`: who "כל הצוות" on
 * the send screen reaches (bigger teams), counted as the database counts it.
 */
export async function demoStaffCount(
  business: string,
  person: string,
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.memberships m
    where m.business_id = ${business} and m.active
      and m.role in ('owner', 'manager', 'worker')
      and m.user_id <> ${person}`;
  return row?.count ?? 0;
}

/** One document, as the database keeps it; null when there is none. */
export async function demoDocument(id: string): Promise<DemoDocument | null> {
  const [row] = await sql<DemoDocument[]>`
    select d.id, d.direction, d.category, p.phone as author,
      d.file_path as "filePath", d.file_kind as "fileKind", d.sample,
      d.opened_at as "openedAt", d.removed_at as "removedAt",
      d.removed_reason as "removedReason"
    from public.documents d
    left join public.profiles p on p.id = d.author_id
    where d.id = ${id}`;
  return row ?? null;
}

/** A recipient's marks on a document, by their phone (E.164). */
export async function demoDocumentMark(
  id: string,
  phone: string,
): Promise<{ openedAt: Date | null; confirmedAt: Date | null } | null> {
  const [row] = await sql<
    { openedAt: Date | null; confirmedAt: Date | null }[]
  >`
    select r.opened_at as "openedAt", r.confirmed_at as "confirmedAt"
    from public.document_recipients r
    join public.profiles p on p.id = r.person_id
    where r.document_id = ${id} and p.phone = ${phone}`;
  return row ?? null;
}

/**
 * A demo business's seeded sick note: the sample its first worker sent to
 * the business at the reset. Null when there is none.
 */
export async function demoSeededSickNote(
  business: DemoChatBusiness = "restaurant",
): Promise<string | null> {
  const [row] = await sql<{ id: string }[]>`
    select d.id from public.documents d
    where d.business_id = ${chatBusiness(business)}
      and d.direction = 'from_person' and d.sample = 'sick_note'
    order by d.sent_at limit 1`;
  return row?.id ?? null;
}

/**
 * A sample sick note the person (by phone, E.164) sends to a demo business
 * now, as the app's demo does (public.send_document with its sample): a
 * document with nothing stored, which its spec takes away
 * (`forgetDemoDocuments`). Returns its id.
 */
export async function sendDemoSickNote(
  phone: string,
  business: DemoChatBusiness = "restaurant",
): Promise<string> {
  const id = chatBusiness(business);
  const [row] = await sql<{ id: string }[]>`
    select public.send_document(
      p.id, ${id}::uuid, 'from_person', 'sick_note',
      private.document_title('sick_note'), null, null, false, null,
      'sick_note'
    ) as id
    from public.profiles p where p.phone = ${phone}`;
  if (!row) throw new Error(`No profile for ${phone}`);
  return row.id;
}

/** How many messages a conversation got since `since`. */
export async function demoChatMessagesSince(
  conversation: string,
  since: Date,
): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.chat_messages m
    where m.conversation_id = ${conversation} and m.created_at >= ${since}`;
  return row?.count ?? 0;
}

/**
 * What the newest message with these words in a conversation was sent as
 * ("text" or "announcement"), or null when none has them.
 */
export async function demoChatKind(
  conversation: string,
  words: string,
): Promise<string | null> {
  const [row] = await sql<{ kind: string }[]>`
    select m.kind from public.chat_messages m
    where m.conversation_id = ${conversation} and m.body = ${words}
    order by m.created_at desc
    limit 1`;
  return row?.kind ?? null;
}

/**
 * "הודעה מההנהלה" (chat.announce) taken from the demo restaurant's managers
 * by a rule for their role, or back on its default, which keeps no row:
 * written as `setDemoWorkersFix` writes its rule, with no line to anyone and
 * no row in the log. Back on is the cleanup.
 */
export async function setDemoManagersAnnounce(on: boolean): Promise<void> {
  await sql`delete from public.role_permissions
    where business_id = ${DEMO_RESTAURANT} and role = 'manager'
      and perm = 'chat.announce' and named_role is null`;
  if (!on) {
    await sql`insert into public.role_permissions (business_id, role, perm, allowed)
      values (${DEMO_RESTAURANT}, 'manager', 'chat.announce', false)`;
  }
}

/**
 * Makes these documents' files due for the clean-up: removed (or still
 * removed) with their 10 minutes to undo over, so /cron/chat-files takes
 * their files out of Storage and the rows say their file is gone. Returns
 * the paths still held, for the spec to wait on.
 */
export async function retireDemoDocuments(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  await sql`update public.documents
    set removed_at = coalesce(removed_at, now() - interval '20 minutes'),
      removed_reason = coalesce(removed_reason, 'other'),
      file_gone_after = now() - interval '1 minute'
    where id in ${sql(ids)} and file_path is not null`;
  const rows = await sql<{ path: string }[]>`
    select d.file_path as path from public.documents d
    where d.id in ${sql(ids)} and d.file_path is not null`;
  return rows.map((row) => row.path);
}

/** How many of these documents still hold a file. */
export async function demoDocumentFilesLeft(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.documents d
    where d.id in ${sql(ids)} and d.file_path is not null`;
  return row?.count ?? 0;
}

/**
 * Takes these documents away for good, as only a purge that names their
 * business may: their recipients, their rows, the lines and the log rows
 * about them. Their files must be gone first (`retireDemoDocuments` and the
 * clean-up); one that still holds a file is left, and named in the answer.
 */
export async function forgetDemoDocuments(
  ids: string[],
  business: DemoChatBusiness = "restaurant",
): Promise<string[]> {
  if (ids.length === 0) return [];
  const id = chatBusiness(business);
  const held = await sql<{ id: string }[]>`
    select d.id from public.documents d
    where d.id in ${sql(ids)} and d.file_path is not null`;
  const gone = ids.filter((each) => !held.some((row) => row.id === each));
  if (gone.length > 0) {
    const keys = gone.map((each) => `documents.${each}`);
    await sql.begin(async (tx) => {
      await tx`select set_config('ca.records_purge', ${id}, true)`;
      await tx`delete from public.notifications n
        where n.business_id = ${id} and n.dedupe_key in ${tx(keys)}`;
      await tx`delete from public.audit_log a
        where a.business_id = ${id} and a.action like 'document.%'
          and a.details ->> 'document' in ${tx(gone)}`;
      await tx`delete from public.document_recipients r
        where r.business_id = ${id} and r.document_id in ${tx(gone)}`;
      await tx`delete from public.documents d
        where d.business_id = ${id} and d.id in ${tx(gone)}`;
    });
  }
  return held.map((row) => row.id);
}

/**
 * A real business for each person's notification choices (notifications
 * part 3), which a demo business doesn't offer: an owner and a worker of
 * their own (their numbers are in no other spec), the worker on a published
 * shift next Sunday. Made afresh each run; their choices and devices go with
 * it when the spec is done.
 */
export const SETTINGS_BUSINESS = "00000000-0000-4000-b000-0000000000e3";
export const SETTINGS_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000967",
    name: "דפנה בחירות",
    local: "050-000-0967",
    e164: "+972500000967",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000000968",
    name: "עמית בחירות",
    local: "050-000-0968",
    e164: "+972500000968",
  },
} as const;

const settingsPeople = () =>
  Object.values(SETTINGS_PEOPLE).map((person) => person.id);

/** The business afresh, its people with no choices made and no devices. */
export async function openSettingsBusiness(): Promise<void> {
  await sql`delete from public.notification_preferences
    where user_id in ${sql(settingsPeople())}`;
  await openRealBusiness({
    id: SETTINGS_BUSINESS,
    slug: "settings-e2e",
    name: "עסק לבחירות",
    ...SETTINGS_PEOPLE,
  });
}

/** Forget the business, its people's choices and devices. */
export async function closeSettingsBusiness(): Promise<void> {
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(settingsPeople())}`;
  await sql`delete from public.notification_preferences
    where user_id in ${sql(settingsPeople())}`;
  await deleteRealBusiness(SETTINGS_BUSINESS);
}

export type StoredPreferences = {
  pushOff: string[];
  quietFrom: string | null;
  quietTo: string | null;
  previews: boolean;
  askedAt: string | null;
};

/** A person's choices as stored, or null before they made any. */
export async function storedPreferences(
  userId: string,
): Promise<StoredPreferences | null> {
  const [row] = await sql<StoredPreferences[]>`
    select push_off as "pushOff",
      to_char(quiet_from, 'HH24:MI') as "quietFrom",
      to_char(quiet_to, 'HH24:MI') as "quietTo",
      previews, push_asked_at::text as "askedAt"
    from public.notification_preferences where user_id = ${userId}`;
  return row ?? null;
}

/** Back to no choices made. */
export async function forgetPreferences(userId: string): Promise<void> {
  await sql`delete from public.notification_preferences
    where user_id = ${userId}`;
}

/**
 * A real business for Today's card that offers notifications on the phone
 * (closing the pilot, PR 6), which a demo business never shows: an owner, a
 * worker and an accountant of their own (their numbers are in no other
 * spec), the worker on a published shift next Sunday. Made afresh each run,
 * its people with no choices made and no devices; they go with it.
 */
export const PUSH_CARD_BUSINESS = "00000000-0000-4000-b000-0000000000e4";
export const PUSH_CARD_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000949",
    name: "רוני כרטיס",
    local: "050-000-0949",
    e164: "+972500000949",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000000950",
    name: "טל כרטיס",
    local: "050-000-0950",
    e164: "+972500000950",
  },
  accountant: {
    id: "00000000-0000-4000-a000-000000000970",
    name: "שני כרטיס",
    local: "050-000-0970",
    e164: "+972500000970",
  },
} as const;

const pushCardPeople = () =>
  Object.values(PUSH_CARD_PEOPLE).map((person) => person.id);

/** The business afresh, its accountant in it too. */
export async function openPushCardBusiness(): Promise<void> {
  await sql`delete from public.notification_preferences
    where user_id in ${sql(pushCardPeople())}`;
  await openRealBusiness({
    id: PUSH_CARD_BUSINESS,
    slug: "push-card-e2e",
    name: "עסק לכרטיס ההתראות",
    owner: PUSH_CARD_PEOPLE.owner,
    worker: PUSH_CARD_PEOPLE.worker,
  });
  await ensureLogins([PUSH_CARD_PEOPLE.accountant]);
  await sql`delete from public.push_subscriptions
    where user_id = ${PUSH_CARD_PEOPLE.accountant.id}`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${PUSH_CARD_BUSINESS}, ${PUSH_CARD_PEOPLE.accountant.id},
      'accountant')`;
}

/** Forget the business, its people's choices and devices. */
export async function closePushCardBusiness(): Promise<void> {
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(pushCardPeople())}`;
  await sql`delete from public.notification_preferences
    where user_id in ${sql(pushCardPeople())}`;
  await deleteRealBusiness(PUSH_CARD_BUSINESS);
}

/**
 * A running clock station of the push card's business, as another device
 * locked it, with a secret only the test holds, to set as a device's cookie
 * (`STATION_COOKIE`). It goes with the business, or by
 * `clearPushCardStations`.
 */
export async function addPushCardStation(): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
  await sql`insert into public.clock_stations (business_id, name, token_hash)
    values (${PUSH_CARD_BUSINESS}, ${"עמדת הכרטיס"}, ${tokenHash})`;
  return token;
}

/** No clock stations at the push card's business. */
export async function clearPushCardStations(): Promise<void> {
  await sql`delete from public.clock_stations
    where business_id = ${PUSH_CARD_BUSINESS}`;
}

/** The worker's requests in the push card's business, withdrawn. */
export async function withdrawPushCardShift(): Promise<void> {
  await sql`
    select public.cancel_shift_swap(${PUSH_CARD_PEOPLE.worker.id}::uuid, w.id)
    from public.shift_swaps w
    where w.business_id = ${PUSH_CARD_BUSINESS} and w.status = 'open'`;
}

/**
 * Quiet hours straight into the database, on Israel's clock: from an hour
 * ago until `minutes` minutes from now, in whole minutes (so they end at
 * least `minutes - 1` minutes from now), with the moment inside them. Written
 * this way nothing already waiting is planned again: set them before the
 * line. Returns when they end, "HH:MM".
 */
export async function quietUntilSoon(
  userId: string,
  minutes: number,
): Promise<string> {
  const [row] = await sql<{ stops: string }[]>`
    insert into public.notification_preferences as p
      (user_id, quiet_from, quiet_to, time_zone)
    select ${userId}::uuid,
      date_trunc('minute', here.t - interval '1 hour')::time,
      date_trunc('minute', here.t + make_interval(mins => ${minutes}::int))::time,
      'Asia/Jerusalem'
    from (select now() at time zone 'Asia/Jerusalem' as t) here
    on conflict (user_id) do update
      set quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to,
        time_zone = excluded.time_zone, updated_at = now()
    returning to_char(p.quiet_to, 'HH24:MI') as stops`;
  if (!row) throw new Error("No quiet hours written");
  return row.stops;
}

/**
 * A device for the person, as saving one leaves it, sending to `origin`
 * (the tests' loopback push service), of the kind `label` (a computer
 * unless said). Returns its endpoint.
 */
export async function addTestDevice(
  userId: string,
  origin: string,
  label: "iphone" | "ipad" | "android" | "computer" = "computer",
): Promise<string> {
  const endpoint = `${origin}/push/${randomUUID()}`;
  await sql`insert into public.push_subscriptions
      (user_id, endpoint, endpoint_hash, p256dh, auth_secret, label)
    values (${userId}, ${endpoint}, private.endpoint_hash(${endpoint}),
      ${`B${"A".repeat(86)}`}, 'aW5zdGFudC1hdXRoLWtleQ', ${label})`;
  return endpoint;
}

/** Forget the person's devices. */
export async function forgetDevices(userId: string): Promise<void> {
  await sql`delete from public.push_subscriptions where user_id = ${userId}`;
}

/**
 * The settings business's worker gives away their shift, through the
 * database function the app uses: whoever could take it gets a line.
 */
export async function giveSettingsShift(): Promise<void> {
  await sql`
    select public.request_shift_swap(${SETTINGS_PEOPLE.worker.id}::uuid, s.id)
    from public.schedule_shifts s
    where s.business_id = ${SETTINGS_BUSINESS}
    order by s.day limit 1`;
}

/** The worker's requests in the settings business, withdrawn. */
export async function withdrawSettingsShift(): Promise<void> {
  await sql`
    select public.cancel_shift_swap(${SETTINGS_PEOPLE.worker.id}::uuid, w.id)
    from public.shift_swaps w
    where w.business_id = ${SETTINGS_BUSINESS} and w.status = 'open'`;
}

/**
 * A line for the settings business's owner, written as the producers write
 * them: someone joined. `pushed`: as if it had just gone to their phone,
 * for /push/inbox to show. Returns its id.
 */
export async function notifySettingsOwner({
  pushed = false,
}: {
  pushed?: boolean;
} = {}): Promise<string> {
  const dedupe = `team.joined:e2e:settings:${Date.now()}`;
  await sql`select private.notify(
    ${SETTINGS_BUSINESS}::uuid, array[${SETTINGS_PEOPLE.owner.id}::uuid],
    'team.joined',
    ${sql.json({ person: SETTINGS_PEOPLE.worker.id })}::jsonb,
    actor => ${SETTINGS_PEOPLE.worker.id}::uuid,
    audience => 'manager',
    dedupe => ${dedupe}
  )`;
  const [line] = await sql<{ id: string }[]>`
    select id from public.notifications
    where business_id = ${SETTINGS_BUSINESS}
      and user_id = ${SETTINGS_PEOPLE.owner.id} and dedupe_key = ${dedupe}`;
  if (!line) throw new Error("No line for the settings business's owner");
  if (pushed) {
    await sql`update public.notifications
      set push_state = 'sent', pushed_at = now() where id = ${line.id}`;
  }
  return line.id;
}

/**
 * What still waits for a person's phone in the settings business goes no
 * more. Nothing sends between the spec's tests (the minute job is off in
 * the tests, and no action of theirs asks for a send), so a line one test
 * leaves waiting would go to the next test's device on its first send.
 */
export async function skipWaitingPushes(userId: string): Promise<void> {
  await sql`update public.notifications set push_state = 'skipped'
    where business_id = ${SETTINGS_BUSINESS}
      and user_id = ${userId} and push_state = 'queued'`;
}

/** A line and what waits for the phone. */
export type PushPlan = {
  id: string;
  state: string;
  /** When it goes to the phone, "HH:MM" in Israel; null for not at all. */
  after: string | null;
  /** Whether that moment is still to come. */
  later: boolean;
};

/** The settings business owner's newest line of a kind, and its push. */
export async function ownerLine(kind: string): Promise<PushPlan | null> {
  const [row] = await sql<PushPlan[]>`
    select id, push_state as state,
      to_char(push_after at time zone 'Asia/Jerusalem', 'HH24:MI') as after,
      coalesce(push_after > now(), false) as later
    from public.notifications
    where business_id = ${SETTINGS_BUSINESS}
      and user_id = ${SETTINGS_PEOPLE.owner.id} and kind = ${kind}
    order by created_at desc limit 1`;
  return row ?? null;
}

/**
 * As if the person's quiet hours ended now: they stop at this minute on
 * their clock (the end isn't inside them), and the line that waited for
 * them is due. A send holds whatever comes due while they last, so ending
 * them is what lets it go.
 */
export async function endQuietNow(userId: string, id: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`update public.notification_preferences p
      set quiet_to = date_trunc('minute', now() at time zone p.time_zone)::time,
        updated_at = now()
      where p.user_id = ${userId} and p.quiet_to is not null`;
    await tx`update public.notifications set push_after = now()
      where id = ${id} and push_state = 'queued'`;
  });
}

/**
 * A real business for the reminders (notifications part 4), which a demo
 * business never gets: an owner and two workers of their own (their numbers
 * are in no other spec). Next week is open and not published, and one of the
 * workers has sent availability for it; one press clocks in and out. Made
 * afresh by each test that uses it; its people's devices and choices go with
 * it when the test is done.
 */
export const REMINDERS_BUSINESS = "00000000-0000-4000-b000-0000000000e7";
export const REMINDERS_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000971",
    name: "רונית תזכורות",
    local: "050-000-0971",
    e164: "+972500000971",
  },
  /** Hasn't sent next week's availability. */
  missing: {
    id: "00000000-0000-4000-a000-000000000972",
    name: "טל תזכורות",
    local: "050-000-0972",
    e164: "+972500000972",
  },
  /** Sent it when the business opened. */
  sent: {
    id: "00000000-0000-4000-a000-000000000973",
    name: "שחר תזכורות",
    local: "050-000-0973",
    e164: "+972500000973",
  },
} as const;

const remindersPeople = () =>
  Object.values(REMINDERS_PEOPLE).map((person) => person.id);

/** Next week as the database's reminders read it, and when it is due. */
export type RemindersWeek = {
  /** YYYY-MM-DD */
  startsOn: string;
  /** The week as the lines name it, "29.11". */
  date: string;
  /** When its availability is due, by the business's settings. */
  dueAt: Date;
  /** That moment's weekday (0 = Sunday) and time, on the business's clock. */
  dueDay: number;
  dueTime: string;
};

/** The business afresh: its people with no devices and no choices made. */
export async function openRemindersBusiness(): Promise<RemindersWeek> {
  await deleteRealBusiness(REMINDERS_BUSINESS);
  await ensureLogins(Object.values(REMINDERS_PEOPLE));
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(remindersPeople())}`;
  await sql`delete from public.notification_preferences
    where user_id in ${sql(remindersPeople())}`;
  await sql`insert into public.businesses (id, slug, name)
    values (${REMINDERS_BUSINESS}, 'reminders-e2e', 'עסק לתזכורות')`;
  await sql`select public.apply_template(${REMINDERS_BUSINESS}, 'retail')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${REMINDERS_BUSINESS}, ${REMINDERS_PEOPLE.owner.id}, 'owner'),
      (${REMINDERS_BUSINESS}, ${REMINDERS_PEOPLE.missing.id}, 'worker'),
      (${REMINDERS_BUSINESS}, ${REMINDERS_PEOPLE.sent.id}, 'worker')`;
  await sql`update public.business_modules
    set settings = settings || ${sql.json({ requirePunchCode: false })}::jsonb
    where business_id = ${REMINDERS_BUSINESS} and module_key = 'time_clock'`;
  // Next week and its due moment, from the same functions the reminders use.
  const [week] = await sql<RemindersWeek[]>`
    select w.starts_on::text as "startsOn",
      to_char(w.starts_on, 'FMDD.FMMM') as date,
      d.due as "dueAt",
      extract(dow from d.due at time zone r.tz_name)::int as "dueDay",
      to_char(d.due at time zone r.tz_name, 'HH24:MI') as "dueTime"
    from private.availability_rules(${REMINDERS_BUSINESS}::uuid) r
    cross join lateral (
      select private.week_start_after(now(), r.tz_name, r.first_day) as starts_on
    ) w
    cross join lateral (
      select private.availability_due_at(${REMINDERS_BUSINESS}::uuid, w.starts_on)
        as due
    ) d`;
  if (!week) throw new Error("No next week for the reminders");
  await sql`select public.open_schedule_week(${REMINDERS_BUSINESS},
    ${week.startsOn}::date, ${week.dueAt}::timestamptz)`;
  await sendRemindersAvailability(REMINDERS_PEOPLE.sent.id);
  return week;
}

/** Forget the business, its people's devices and choices. */
export async function closeRemindersBusiness(): Promise<void> {
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(remindersPeople())}`;
  await sql`delete from public.notification_preferences
    where user_id in ${sql(remindersPeople())}`;
  await deleteRealBusiness(REMINDERS_BUSINESS);
}

/**
 * What the minute job does, at a moment the test chooses, in the reminders
 * business alone. Returns how many lines it wrote there.
 */
export async function runReminders(at: Date = new Date()): Promise<number> {
  const [row] = await sql<{ written: number }[]>`
    select private.run_reminders(${at}::timestamptz,
      ${REMINDERS_BUSINESS}::uuid) as written`;
  return row?.written ?? 0;
}

/** A line in the reminders business, and what waits for the phone. */
export type ReminderLine = {
  id: string;
  read: boolean;
  settled: boolean;
  state: string;
  /** Whether its push waits for a moment still to come. */
  later: boolean;
  params: Record<string, unknown>;
};

/** A person's lines of a kind in the reminders business, oldest first. */
export async function reminderLines(
  userId: string,
  kind: string,
): Promise<ReminderLine[]> {
  return await sql<ReminderLine[]>`
    select id, read_at is not null as read, resolved_at is not null as settled,
      push_state as state, coalesce(push_after > now(), false) as later, params
    from public.notifications
    where business_id = ${REMINDERS_BUSINESS} and user_id = ${userId}
      and kind = ${kind}
    order by created_at, id`;
}

/**
 * The person sends next week's availability to the reminders business,
 * through the database function the app uses: 09:00–17:00 on its first day.
 */
export async function sendRemindersAvailability(userId: string): Promise<void> {
  await sql`
    select public.submit_availability(${userId}::uuid, w.id,
      jsonb_build_array(jsonb_build_object(
        'day', w.starts_on::text, 'start', '09:00', 'end', '17:00')),
      null::text)
    from public.schedule_weeks w
    where w.business_id = ${REMINDERS_BUSINESS}
    order by w.starts_on desc
    limit 1`;
}

/**
 * Someone in the reminders business clocked in `hoursAgo` hours ago and is
 * still on the clock, with no shift that day. Returns when they clocked in.
 */
export async function openReminderEntry(
  userId: string,
  hoursAgo: number,
): Promise<Date> {
  const since = new Date(Date.now() - hoursAgo * 3_600_000);
  await sql`insert into public.time_entries (business_id, user_id, clock_in)
    values (${REMINDERS_BUSINESS}, ${userId}, ${since})`;
  return since;
}

/** The reminders business's notification settings, as stored. */
export async function remindersSettings(): Promise<Record<string, unknown>> {
  const [row] = await sql<{ settings: Record<string, unknown> }[]>`
    select settings from public.business_modules
    where business_id = ${REMINDERS_BUSINESS}
      and module_key = 'notifications'`;
  return row?.settings ?? {};
}

/** Some of the reminders business's notification settings, written as is. */
export async function setRemindersSettings(
  settings: Record<string, number>,
): Promise<void> {
  await sql`update public.business_modules
    set settings = settings || ${sql.json(settings)}::jsonb
    where business_id = ${REMINDERS_BUSINESS}
      and module_key = 'notifications'`;
}

/**
 * Who sees pay from the console (Orel's payroll decision 1): a real business
 * the ConceptApp team changes it in, as its owner would, with an owner and a
 * worker of its own (their ids and numbers are in no other spec, and in no
 * pgTAP test either, which runs on the same local database and keeps its
 * logins), from the shop's template, so the time clock is on. Made afresh
 * each run, through the database functions the app uses.
 */
export const PAY_ACCESS_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000e8",
  slug: "pay-access-e2e",
  name: "החנות של מי רואה שכר",
} as const;
export const PAY_ACCESS_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000947",
    name: "אביטל שכר",
    local: "050-000-0947",
    e164: "+972500000947",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000000948",
    name: "עידו שכר",
    local: "050-000-0948",
    e164: "+972500000948",
  },
} as const;

export async function openPayAccessBusiness(): Promise<void> {
  await openRealBusiness({ ...PAY_ACCESS_BUSINESS, ...PAY_ACCESS_PEOPLE });
}

/** Forget the business, when the spec is done. */
export async function closePayAccessBusiness(): Promise<void> {
  await deleteRealBusiness(PAY_ACCESS_BUSINESS.id);
}

/**
 * The time clock and chat on or off in the business: with both off, pay
 * access opens nothing there, and the console offers none.
 */
export async function setPayAccessModules(on: boolean): Promise<void> {
  await sql`update public.business_modules set enabled = ${on}
    where business_id = ${PAY_ACCESS_BUSINESS.id}
      and module_key in ('time_clock', 'chat')`;
}

/** The roles the business gives pay access to, in order. */
export async function payAccessRoles(): Promise<string[]> {
  const rows = await sql<{ role: string }[]>`
    select role::text as role from public.role_permissions
    where business_id = ${PAY_ACCESS_BUSINESS.id} and perm = 'clock.payroll'
      and allowed
    order by role`;
  return rows.map((row) => row.role);
}

/** Whether the person was given pay access in the business on their own. */
export async function payAccessPersonal(userId: string): Promise<boolean> {
  const [row] = await sql<{ personal: boolean }[]>`
    select 'clock.payroll' = any (perms) as personal from public.memberships
    where business_id = ${PAY_ACCESS_BUSINESS.id} and user_id = ${userId}`;
  return row?.personal ?? false;
}

/**
 * The business's changes of who sees pay, oldest first: grant or revoke, by
 * whom (their id) and for whom (a role, or a person's id).
 */
export async function payAccessLog(): Promise<
  {
    action: string;
    actor: string | null;
    role: string | null;
    person: string | null;
  }[]
> {
  return await sql<
    {
      action: string;
      actor: string | null;
      role: string | null;
      person: string | null;
    }[]
  >`
    select action, actor_id::text as actor, details ->> 'role' as role,
      details ->> 'person' as person
    from public.audit_log
    where business_id = ${PAY_ACCESS_BUSINESS.id}
      and action in ('permission.grant', 'permission.revoke')
    order by created_at, id`;
}

/** The person's lines about their pay access in the business: who wrote them and whether settled. */
export async function payAccessLines(
  userId: string,
): Promise<{ actor: string | null; settled: boolean }[]> {
  return await sql<{ actor: string | null; settled: boolean }[]>`
    select actor_id::text as actor, resolved_at is not null as settled
    from public.notifications
    where business_id = ${PAY_ACCESS_BUSINESS.id} and user_id = ${userId}
      and kind = 'access.pay_granted'
    order by created_at`;
}

/**
 * A sign-in number changed from the console (closing the pilot, PR 23): a
 * real business of its own, never a demo one, whose people keep their
 * numbers, from the shop's template, with an owner and a worker whose number
 * the platform admin changes and puts back. Their ids and numbers, and the
 * new number, are in no other spec or pgTAP file. Made afresh for each
 * test, the worker's number put back first, with the team's step, when a
 * run before stopped halfway (a login made before is kept as it is).
 */
export const PHONE_CHANGE_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000f5",
  slug: "phone-change-e2e",
  name: "המכולת של המספר החדש",
} as const;
export const PHONE_CHANGE_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000006401",
    name: "נגה מספר",
    local: "050-000-6401",
    e164: "+972500006401",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000006402",
    name: "איתי מספר",
    local: "050-000-6402",
    e164: "+972500006402",
  },
} as const;
/** The worker's new number, nobody's. */
export const PHONE_CHANGE_NEW = {
  local: "050-000-6403",
  e164: "+972500006403",
} as const;

/** The worker's own number again, as supabase/README.md changes one, if it isn't. */
async function restorePhoneChangeWorker(): Promise<void> {
  const { worker } = PHONE_CHANGE_PEOPLE;
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.phone_change', ${worker.id}, true)`;
    await tx`update auth.users set phone = ${worker.e164.slice(1)}
      where id = ${worker.id}
        and phone is distinct from ${worker.e164.slice(1)}`;
  });
}

export async function openPhoneChangeBusiness(): Promise<void> {
  await restorePhoneChangeWorker();
  await openRealBusiness({ ...PHONE_CHANGE_BUSINESS, ...PHONE_CHANGE_PEOPLE });
}

/** The worker's number put back, and the business gone, when the spec is done. */
export async function closePhoneChangeBusiness(): Promise<void> {
  await restorePhoneChangeWorker();
  await deleteRealBusiness(PHONE_CHANGE_BUSINESS.id);
}

/**
 * The worker's numbers as the database has them: their sign-in's, as the
 * auth server keeps it (no +), and their profile's.
 */
export async function phoneChangeWorkerNumbers(): Promise<{
  signsIn: string | null;
  shown: string | null;
}> {
  const [row] = await sql<{ signsIn: string | null; shown: string | null }[]>`
    select u.phone as "signsIn", p.phone as shown
    from auth.users u join public.profiles p on p.id = u.id
    where u.id = ${PHONE_CHANGE_PEOPLE.worker.id}`;
  return row ?? { signsIn: null, shown: null };
}

/**
 * How signed in the worker is, as the auth server keeps it: their sessions,
 * one for each device, and the refresh tokens that renew them.
 */
export async function phoneChangeWorkerSignIns(): Promise<{
  sessions: number;
  tokens: number;
}> {
  const { worker } = PHONE_CHANGE_PEOPLE;
  const [row] = await sql<{ sessions: number; tokens: number }[]>`
    select
      (select count(*)::integer from auth.sessions
       where user_id = ${worker.id}) as sessions,
      (select count(*)::integer from auth.refresh_tokens
       where user_id = ${worker.id}) as tokens`;
  return row ?? { sessions: 0, tokens: 0 };
}

/**
 * The audit lines of the worker's number since `since`, oldest first: who
 * wrote each, its business and its details. The log is kept, so a run
 * before left its own lines.
 */
export async function phoneChangeLines(since: Date): Promise<
  {
    actor: string | null;
    business: string | null;
    details: Record<string, unknown>;
  }[]
> {
  return await sql<
    {
      actor: string | null;
      business: string | null;
      details: Record<string, unknown>;
    }[]
  >`
    select actor_id::text as actor, business_id::text as business, details
    from public.audit_log
    where action = 'member.phone'
      and details ->> 'person' = ${PHONE_CHANGE_PEOPLE.worker.id}
      and created_at >= ${since}
    order by created_at, id`;
}

/**
 * A real business of its own for team changes (Orel, 14 November 2026:
 * removing a person, changing a role, cancelling an invite), since a demo
 * business keeps its people. An owner, a manager and two workers, their
 * numbers and ids in no other spec or pgTAP file; the first worker on a
 * published shift next week, the second on another; one invite nobody has
 * claimed, with a link the spec knows. Made afresh for each test, through
 * the database functions the app uses, and gone after with its records.
 */
export const TEAM_CHANGES_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000e9",
  slug: "team-changes-e2e",
  name: "עסק לשינויים בצוות",
} as const;
export const TEAM_CHANGES_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000957",
    name: "אורנה צוות",
    local: "050-000-0957",
    e164: "+972500000957",
  },
  manager: {
    id: "00000000-0000-4000-a000-000000000958",
    name: "מנחם צוות",
    local: "050-000-0958",
    e164: "+972500000958",
  },
  /** On next week's morning shift; taken off the team. */
  leaving: {
    id: "00000000-0000-4000-a000-000000000959",
    name: "ורד צוות",
    local: "050-000-0959",
    e164: "+972500000959",
  },
  /** On next week's evening shift; their role changes. */
  staying: {
    id: "00000000-0000-4000-a000-000000000960",
    name: "רועי צוות",
    local: "050-000-0960",
    e164: "+972500000960",
  },
} as const;
/**
 * The invite nobody claimed, but `TEAM_CHANGES_JOINER` in one test: its
 * number is in no other spec.
 */
export const TEAM_CHANGES_INVITE = {
  name: "ענבל מוזמנת",
  phone: "+972500000969",
} as const;

/** Next week as the business's lines name it, and the invite's link. */
export type TeamChangesWeek = {
  /** YYYY-MM-DD */
  startsOn: string;
  /** "15.11" */
  date: string;
  /** The invite's token, for `/join/<token>`. */
  token: string;
};

/**
 * A second real business, where the leaving worker keeps the books (an
 * accountant takes no place on a staff): someone taken off one team while
 * another business is open. Made only by the test that needs it.
 */
export const TEAM_CHANGES_OTHER = {
  id: "00000000-0000-4000-b000-0000000000ea",
  slug: "team-changes-other-e2e",
  name: "עסק נוסף לשינויים בצוות",
} as const;

export async function openTeamChangesBusiness(): Promise<TeamChangesWeek> {
  const business = TEAM_CHANGES_BUSINESS;
  const people = TEAM_CHANGES_PEOPLE;
  await closeTeamChangesBusiness();
  await ensureLogins(Object.values(people));
  await sql`insert into public.businesses (id, slug, name)
    values (${business.id}, ${business.slug}, ${business.name})`;
  await sql`select public.apply_template(${business.id}, 'retail')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${business.id}, ${people.owner.id}, 'owner'),
      (${business.id}, ${people.manager.id}, 'manager'),
      (${business.id}, ${people.leaving.id}, 'worker'),
      (${business.id}, ${people.staying.id}, 'worker')`;

  const [week] = await sql<{ id: string; starts_on: string; date: string }[]>`
    with here as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${business.id}
    ),
    next_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from here
    )
    select public.open_schedule_week(${business.id}, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as starts_on,
      to_char(starts_on, 'FMDD.FMMM') as date
    from next_week`;
  if (!week) throw new Error("Could not open next week");
  await sql`select public.publish_week_schedule(${people.owner.id}, ${week.id},
    ${sql.json([
      {
        day: week.starts_on,
        name: "בוקר",
        start: "09:00",
        end: "15:00",
        needed: 1,
        assignees: [{ user: people.leaving.id, position: null }],
      },
      {
        day: week.starts_on,
        name: "ערב",
        start: "15:00",
        end: "21:00",
        needed: 1,
        assignees: [{ user: people.staying.id, position: null }],
      },
    ])})`;
  // Publishing told the two workers; the spec starts from no lines.
  await sql`delete from public.notifications where business_id = ${business.id}`;

  const token = randomBytes(32).toString("base64url");
  await sql`insert into public.invites
      (business_id, phone, role, full_name, token_hash, invited_by, expires_at)
    values (${business.id}, ${TEAM_CHANGES_INVITE.phone}, 'worker',
      ${TEAM_CHANGES_INVITE.name},
      ${createHash("sha256").update(token, "utf8").digest("hex")},
      ${people.owner.id}, now() + interval '14 days')`;
  return { startsOn: week.starts_on, date: week.date, token };
}

/**
 * Both businesses gone with their records, and the business no longer a
 * demo: `private.demo_businesses` has no foreign key, so a row left behind
 * would close the next run's business to changes.
 */
export async function closeTeamChangesBusiness(): Promise<void> {
  await sql`delete from private.demo_businesses
    where business_id = ${TEAM_CHANGES_BUSINESS.id}`;
  await deleteRealBusiness(TEAM_CHANGES_OTHER.id);
  await deleteRealBusiness(TEAM_CHANGES_BUSINESS.id);
}

/** The leaving worker also keeps the books of a second business. */
export async function openTeamChangesOther(): Promise<void> {
  const other = TEAM_CHANGES_OTHER;
  await sql`insert into public.businesses (id, slug, name)
    values (${other.id}, ${other.slug}, ${other.name})`;
  await sql`select public.apply_template(${other.id}, 'retail')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${other.id}, ${TEAM_CHANGES_PEOPLE.leaving.id}, 'accountant')`;
}

/**
 * The invite's own number with a login and a name of its own, different
 * from the invite's: someone already named elsewhere who joins by the
 * invite (known issue 20). Its id is in no other spec.
 */
export const TEAM_CHANGES_JOINER = {
  id: "00000000-0000-4000-a000-000000000969",
  name: "ענבל כהן",
  local: "050-000-0969",
  e164: TEAM_CHANGES_INVITE.phone,
} as const;

/**
 * The joiner keeps the books of the second business (an accountant takes
 * no place on a staff, so the invite to the first one's staff is open to
 * her), under her own name, written afresh each time.
 */
export async function openTeamChangesJoiner(): Promise<void> {
  const other = TEAM_CHANGES_OTHER;
  await ensureLogins([TEAM_CHANGES_JOINER]);
  await sql`insert into public.businesses (id, slug, name)
    values (${other.id}, ${other.slug}, ${other.name})`;
  await sql`select public.apply_template(${other.id}, 'retail')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${other.id}, ${TEAM_CHANGES_JOINER.id}, 'accountant')`;
}

/**
 * The business becomes a demo closed to invites, as the hosted demos are: it
 * keeps its people (`closeTeamChangesBusiness` undoes it).
 */
export async function closeTeamChangesToInvites(): Promise<void> {
  await sql`insert into private.demo_businesses (business_id, definition)
    values (${TEAM_CHANGES_BUSINESS.id}, '{}')`;
}

/** How many times the log says someone was taken off the team. */
export async function teamChangesRemovals(userId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${TEAM_CHANGES_BUSINESS.id}
      and action = 'member.remove'
      and details ->> 'person' = ${userId}`;
  return row?.count ?? 0;
}

/** How many lines someone has in the business, of every kind. */
export async function teamChangesLineCount(userId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.notifications
    where business_id = ${TEAM_CHANGES_BUSINESS.id} and user_id = ${userId}`;
  return row?.count ?? 0;
}

/** Someone's place in the business, as the database keeps it. */
export async function teamChangesPlace(userId: string): Promise<{
  role: string;
  active: boolean;
  left: boolean;
} | null> {
  const [row] = await sql<{ role: string; active: boolean; left: boolean }[]>`
    select role::text as role, active, left_at is not null as left
    from public.memberships
    where business_id = ${TEAM_CHANGES_BUSINESS.id} and user_id = ${userId}`;
  return row ?? null;
}

/** The name the business gave someone (`public.member_names`), or null for none. */
export async function teamChangesName(userId: string): Promise<string | null> {
  const [row] = await sql<{ name: string }[]>`
    select name from public.member_names
    where business_id = ${TEAM_CHANGES_BUSINESS.id} and user_id = ${userId}`;
  return row?.name ?? null;
}

/** Someone's own name, in their profile, which a business's fix never touches. */
export async function teamChangesOwnName(
  userId: string,
): Promise<string | null> {
  const [row] = await sql<{ full_name: string | null }[]>`
    select full_name from public.profiles where id = ${userId}`;
  return row?.full_name ?? null;
}

/** How many times the log says someone's name was fixed, never which. */
export async function teamChangesNameLines(userId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${TEAM_CHANGES_BUSINESS.id}
      and action = 'member.name'
      and details ->> 'person' = ${userId}`;
  return row?.count ?? 0;
}

/** How many shifts someone is on in the business, past and ahead. */
export async function teamChangesShifts(userId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count
    from public.shift_assignments a
    join public.schedule_shifts s on s.id = a.shift_id
    where s.business_id = ${TEAM_CHANGES_BUSINESS.id} and a.user_id = ${userId}`;
  return row?.count ?? 0;
}

/** Whether the business's invite was cancelled, its row kept. */
export async function teamChangesInviteCancelled(): Promise<boolean> {
  const [row] = await sql<{ cancelled: boolean }[]>`
    select cancelled_at is not null as cancelled from public.invites
    where business_id = ${TEAM_CHANGES_BUSINESS.id}
      and phone = ${TEAM_CHANGES_INVITE.phone}`;
  return row?.cancelled ?? false;
}

/** What someone was told in the business, of a kind: its params. */
export async function teamChangesLines(
  userId: string,
  kind: string,
): Promise<Record<string, unknown>[]> {
  const rows = await sql<{ params: Record<string, unknown> }[]>`
    select params from public.notifications
    where business_id = ${TEAM_CHANGES_BUSINESS.id} and user_id = ${userId}
      and kind = ${kind}
    order by created_at`;
  return rows.map((row) => row.params);
}

/**
 * Where the real clock is in the business's week running now: the spec of
 * the running week seeds it relative to now and skips near its edges.
 */
export async function teamChangesRunningWeekClock(): Promise<RunningWeekClock> {
  return await runningWeekClockOf(TEAM_CHANGES_BUSINESS.id);
}

/** The week running now as the business's lines name it, and today there. */
export type TeamChangesRunningWeek = Omit<TeamChangesWeek, "token"> & {
  /** Today in the business's zone, YYYY-MM-DD. */
  today: string;
};

/**
 * This week at the business, published to the team relative to the real
 * clock (the running-week plan's R4), through the database functions the
 * app uses, as its owner: one shift today, "סגירה", starting in an hour for
 * an hour, with the leaving worker on it, so taking them off the team frees
 * a place in the week under way. The week's first publish (a week never
 * published is free, 20261115000300_running_week.sql), and the lines it
 * wrote go, as `openTeamChangesBusiness`'s do. Callers skip near the week's
 * edges and near midnight (`teamChangesRunningWeekClock`).
 */
export async function publishTeamChangesRunningWeek(): Promise<TeamChangesRunningWeek> {
  const business = TEAM_CHANGES_BUSINESS;
  const people = TEAM_CHANGES_PEOPLE;
  const [week] = await sql<
    {
      id: string;
      starts_on: string;
      date: string;
      today: string;
      starts: string;
      ends: string;
    }[]
  >`
    with here as (
      select date_trunc('minute', now() at time zone b.timezone) as local,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${business.id}
    ),
    this_week as (
      select local,
        local::date - ((extract(dow from local)::int - starts_on + 7) % 7)
          as starts_on
      from here
    )
    select public.open_schedule_week(${business.id}, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as starts_on,
      to_char(starts_on, 'FMDD.FMMM') as date,
      local::date::text as today,
      to_char(local + interval '1 hour', 'HH24:MI') as starts,
      to_char(local + interval '2 hours', 'HH24:MI') as ends
    from this_week`;
  if (!week) throw new Error("Could not open this week");
  await sql`select public.publish_week_schedule(${people.owner.id}, ${week.id},
    ${sql.json([
      {
        day: week.today,
        name: "סגירה",
        start: week.starts,
        end: week.ends,
        needed: 1,
        assignees: [{ user: people.leaving.id, position: null }],
      },
    ])})`;
  await sql`delete from public.notifications where business_id = ${business.id}`;
  return { startsOn: week.starts_on, date: week.date, today: week.today };
}

/**
 * Whether someone's line about a week's freed shifts was settled (published
 * again, or nothing left), or null when they have none for the week.
 */
export async function teamChangesUnfilledSettled(
  userId: string,
  startsOn: string,
): Promise<boolean | null> {
  const [row] = await sql<{ settled: boolean }[]>`
    select resolved_at is not null as settled from public.notifications
    where business_id = ${TEAM_CHANGES_BUSINESS.id} and user_id = ${userId}
      and kind = 'schedule.unfilled' and params ->> 'startsOn' = ${startsOn}`;
  return row?.settled ?? null;
}

/** The owner takes the leaving worker off the team, as the app does. */
export async function removeTeamChangesWorker(): Promise<void> {
  await sql`select public.remove_member(${TEAM_CHANGES_PEOPLE.owner.id}::uuid,
    ${TEAM_CHANGES_BUSINESS.id}::uuid, ${TEAM_CHANGES_PEOPLE.leaving.id}::uuid)`;
}

/**
 * Roles and permissions, the owner's own screen (the roles plan's R9): a real
 * business of its own, from the shop's template (scheduling, the time clock,
 * lists and chat on), with an owner, a manager and a worker whose ids and
 * numbers are in no other spec or pgTAP file, every rule on its default, so
 * no spec's change to a demo business's matrix reaches it, nor its changes
 * any other spec. Made afresh for each test, through the database functions
 * the app uses, and gone after with its records.
 */
export const ROLES_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000eb",
  slug: "roles-e2e",
  name: "עסק לתפקידים והרשאות",
} as const;
export const ROLES_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000937",
    name: "רונית תפקידים",
    local: "050-000-0937",
    e164: "+972500000937",
  },
  manager: {
    id: "00000000-0000-4000-a000-000000000938",
    name: "מאיר תפקידים",
    local: "050-000-0938",
    e164: "+972500000938",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000000939",
    name: "נועה תפקידים",
    local: "050-000-0939",
    e164: "+972500000939",
  },
} as const;

export async function openRolesBusiness(): Promise<void> {
  const business = ROLES_BUSINESS;
  const people = Object.values(ROLES_PEOPLE);
  await closeRolesBusiness();
  await ensureLogins(people);
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(people.map((p) => p.id))}`;
  await sql`insert into public.businesses (id, slug, name)
    values (${business.id}, ${business.slug}, ${business.name})`;
  await sql`select public.apply_template(${business.id}, 'retail')`;
  // The template's own role goes (with its rules): the specs here name
  // theirs and read them back as the business's only ones (`rolesNamed`).
  await sql`delete from public.business_roles where business_id = ${business.id}`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${business.id}, ${ROLES_PEOPLE.owner.id}, 'owner'),
      (${business.id}, ${ROLES_PEOPLE.manager.id}, 'manager'),
      (${business.id}, ${ROLES_PEOPLE.worker.id}, 'worker')`;
}

/** Forget the business, when the test is done. */
export async function closeRolesBusiness(): Promise<void> {
  await deleteRealBusiness(ROLES_BUSINESS.id);
}

/**
 * Whether everyone in a role of the business sees pay, as its owner switches
 * it on "מי רואה שכר", through the same database function the app uses.
 */
export async function setRolesPayRole(
  role: "manager" | "worker",
  granted: boolean,
): Promise<void> {
  await sql`select public.set_role_permission(${ROLES_PEOPLE.owner.id}::uuid,
    ${ROLES_BUSINESS.id}::uuid, ${role}, 'clock.payroll', ${granted})`;
}

export type RoleRule = { role: string; perm: string; allowed: boolean };

/**
 * The business's own rules for its managers and workers, pay apart, by role
 * and key: what the screen's changes wrote (a rule back on its default has
 * no row). A role the business named has its own (`rolesNamed`).
 */
export async function rolesRules(): Promise<RoleRule[]> {
  return await sql<RoleRule[]>`
    select role::text as role, perm, allowed from public.role_permissions
    where business_id = ${ROLES_BUSINESS.id} and perm <> 'clock.payroll'
      and named_role is null
    order by role, perm`;
}

export type NamedRoleRow = {
  name: string;
  base: string;
  archived: boolean;
  /** How many rules of its own it has: none while it follows its base. */
  rules: number;
  /** How many people hold it. */
  people: number;
};

/** The roles the business named itself (the roles plan's R11a), in their order. */
export async function rolesNamed(): Promise<NamedRoleRow[]> {
  return await sql<NamedRoleRow[]>`
    select br.name, br.base::text as base, br.archived_at is not null as archived,
      (select count(*)::int from public.role_permissions rp
       where rp.named_role = br.id) as rules,
      (select count(*)::int from public.memberships m
       where m.named_role = br.id and m.active) as people
    from public.business_roles br
    where br.business_id = ${ROLES_BUSINESS.id}
    order by br.sort`;
}

/**
 * Someone's role in the business, and the name of the role the business
 * named that they hold (the roles plan's R11b), or null; null for someone
 * not in it.
 */
export async function rolesPlace(
  userId: string,
): Promise<{ role: string; named: string | null } | null> {
  const [row] = await sql<{ role: string; named: string | null }[]>`
    select m.role::text as role, br.name as named
    from public.memberships m
    left join public.business_roles br on br.id = m.named_role
    where m.business_id = ${ROLES_BUSINESS.id} and m.user_id = ${userId}`;
  return row ?? null;
}

export type RoleLine = {
  who: string;
  area: string;
  read: boolean;
  /** What waits for the phone: 'none' for a line in the app alone. */
  push: string;
};

/**
 * The lines that tell a role's people what it does changed (the roles
 * plan's R10, `role.changed`), by person and area.
 */
export async function rolesLines(): Promise<RoleLine[]> {
  return await sql<RoleLine[]>`
    select n.user_id::text as who, n.params ->> 'area' as area,
      n.read_at is not null as read, n.push_state as push
    from public.notifications n
    where n.business_id = ${ROLES_BUSINESS.id} and n.kind = 'role.changed'
    order by n.user_id, n.params ->> 'area'`;
}

/**
 * Orel's case (L6b-2; 16 November 2026): someone in a role the business
 * names on workers ("עובד בכיר"), whose id and number are in no other spec
 * or pgTAP file. Not one of `ROLES_PEOPLE`, so the other tests' business has
 * the three of them alone; `addRolesSenior` brings them in.
 */
export const ROLES_SENIOR = {
  id: "00000000-0000-4000-a000-000000000940",
  name: "דני תפקידים",
  local: "050-000-0940",
  e164: "+972500000940",
} as const;

/**
 * A role the business names on workers, made through the database function
 * the owner's screen uses, with no rule of its own (as workers are), and
 * `ROLES_SENIOR` in it, as the team screen leaves someone given it.
 */
export async function addRolesSenior(name: string): Promise<void> {
  await ensureLogins([ROLES_SENIOR]);
  const [role] = await sql<{ id: string }[]>`
    select public.create_business_role(${ROLES_PEOPLE.owner.id}::uuid,
      ${ROLES_BUSINESS.id}::uuid, 'worker', ${name}) as id`;
  if (!role) throw new Error(`Could not add ${name}`);
  await sql`insert into public.memberships (business_id, user_id, role, named_role)
    values (${ROLES_BUSINESS.id}, ${ROLES_SENIOR.id}, 'worker', ${role.id})`;
}

/**
 * A list typed now and sent by the owner to every worker by their role (so
 * to a role the business named on them too), with one reading, which
 * `finisher` gives and closes it with, as their own screen would; its finish
 * moved back `minutes`, past the five minutes to take it back. Its id.
 */
export async function rolesClosedList(
  name: string,
  label: string,
  reading: number,
  finisher: string,
  minutes: number,
): Promise<string> {
  const list = {
    name,
    items: [{ kind: "number", label, unit: "°C", min: 0, max: 5 }],
    recipient: { kind: "role", role: "worker" },
  };
  const [row] = await sql<{ id: string | null }[]>`
    select public.send_list(${ROLES_PEOPLE.owner.id}::uuid,
      ${ROLES_BUSINESS.id}::uuid, ${sql.json(list)}::jsonb) as id`;
  if (!row?.id) throw new Error(`No list ${name} was sent`);
  await sql`select public.set_list_item(${finisher}::uuid,
    (select i.id from public.list_items i where i.list_id = ${row.id}
      order by i.position limit 1),
    ${sql.json({ reading })}::jsonb)`;
  await sql`select public.finish_list(${finisher}::uuid, ${row.id}::uuid)`;
  await sql`update public.lists
    set finished_at = finished_at - make_interval(mins => ${minutes})
    where id = ${row.id}`;
  return row.id;
}

export type RolesList = {
  status: string;
  finishedBy: string | null;
  /** Its first item's reading. */
  reading: number | null;
  /** Its history's rows marked fixed (L6b-1). */
  fixes: number;
  /** Who made the last of them. */
  fixedBy: string | null;
};

/** One of the business's lists: how it is closed, and its fixes. */
export async function rolesList(id: string): Promise<RolesList | null> {
  const [row] = await sql<RolesList[]>`
    select l.status, l.finished_by::text as "finishedBy",
      (select i.reading::float8 from public.list_items i
        where i.list_id = l.id order by i.position limit 1) as reading,
      (select count(*)::int from public.list_item_changes c
        where c.list_id = l.id and c.fixed) as fixes,
      (select c.changed_by::text from public.list_item_changes c
        where c.list_id = l.id and c.fixed
        order by c.changed_at desc, c.id desc limit 1) as "fixedBy"
    from public.lists l
    where l.id = ${id} and l.business_id = ${ROLES_BUSINESS.id}`;
  return row ?? null;
}

/** Who switched a role's permission in the business, oldest first. */
export async function rolesLogActors(): Promise<(string | null)[]> {
  const rows = await sql<{ actor: string | null }[]>`
    select actor_id::text as actor from public.audit_log
    where business_id = ${ROLES_BUSINESS.id} and action = 'role.permission'
    order by created_at, id`;
  return rows.map((row) => row.actor);
}

/**
 * A real business on its first day, for the owner's first steps on Today:
 * opened from the general template (no job roles, shifts or departments) with
 * no address and no Shabbat city, its owner alone in it. A demo business
 * never has the steps, so this one is its own, made afresh for each test and
 * gone after. Its people's numbers are in no other spec.
 */
export const FIRST_STEPS_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000ec",
  slug: "first-steps-e2e",
  name: "עסק לצעדים ראשונים",
} as const;
export const FIRST_STEPS_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000977",
    name: "שקד צעדים",
    local: "050-000-0977",
    e164: "+972500000977",
  },
  /** Joins only when a test says so. */
  worker: {
    id: "00000000-0000-4000-a000-000000000989",
    name: "ירדן צעדים",
    local: "050-000-0989",
    e164: "+972500000989",
  },
} as const;

export async function openFirstStepsBusiness(): Promise<void> {
  const business = FIRST_STEPS_BUSINESS;
  const people = FIRST_STEPS_PEOPLE;
  await closeFirstStepsBusiness();
  await ensureLogins(Object.values(people));
  await sql`insert into public.businesses (id, slug, name, address, shabbat_city)
    values (${business.id}, ${business.slug}, ${business.name}, null, null)`;
  await sql`select public.apply_template(${business.id}, 'general')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${business.id}, ${people.owner.id}, 'owner')`;
}

/** The business gone with its records, when the test is done. */
export async function closeFirstStepsBusiness(): Promise<void> {
  await deleteRealBusiness(FIRST_STEPS_BUSINESS.id);
}

/** The business's address and the city its Shabbat times follow. */
export async function setFirstStepsDetails(
  address: string,
  city: string,
): Promise<void> {
  await sql`update public.businesses
    set address = ${address}, shabbat_city = ${city}
    where id = ${FIRST_STEPS_BUSINESS.id}`;
}

/** The worker joins the team. */
export async function joinFirstStepsWorker(): Promise<void> {
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${FIRST_STEPS_BUSINESS.id}, ${FIRST_STEPS_PEOPLE.worker.id}, 'worker')`;
}

/** Two job roles and one regular shift in the scheduling settings. */
export async function setFirstStepsStaffing(): Promise<void> {
  await sql`update public.business_modules
    set settings = settings || ${sql.json({
      positions: [
        { key: "front", name: "קבלה" },
        { key: "back", name: "תפעול" },
      ],
      shifts: [
        {
          key: "morning",
          name: "בוקר",
          days: [0, 1, 2, 3, 4],
          start: "09:00",
          end: "16:00",
          needed: 1,
        },
      ],
    })}::jsonb
    where business_id = ${FIRST_STEPS_BUSINESS.id}
      and module_key = 'scheduling'`;
}

/**
 * Next week published by the owner, through the database functions the app
 * uses, with the worker on its one shift (the worker must have joined).
 */
export async function publishFirstStepsWeek(): Promise<void> {
  const business = FIRST_STEPS_BUSINESS;
  const people = FIRST_STEPS_PEOPLE;
  const [week] = await sql<{ id: string; starts_on: string }[]>`
    with here as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${business.id}
    ),
    next_week as (
      select today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from here
    )
    select public.open_schedule_week(${business.id}, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as starts_on
    from next_week`;
  if (!week) throw new Error("Could not open next week");
  await sql`select public.publish_week_schedule(${people.owner.id}, ${week.id},
    ${sql.json([
      {
        day: week.starts_on,
        name: "בוקר",
        start: "09:00",
        end: "16:00",
        needed: 1,
        assignees: [{ user: people.worker.id, position: null }],
      },
    ])})`;
}

/**
 * A department with nobody in it yet, with lists on (what reads the
 * departments). Its key is made from the order it was added in.
 */
export async function addFirstStepsDepartment(name: string): Promise<void> {
  const business = FIRST_STEPS_BUSINESS.id;
  await sql`insert into public.business_modules (business_id, module_key, enabled)
    values (${business}, 'lists', true)
    on conflict (business_id, module_key) do update set enabled = true`;
  await sql`insert into public.departments (business_id, key, name, position)
    select ${business}, 'e2e-' || (count(*) + 1), ${name}, count(*)::smallint
    from public.departments where business_id = ${business}`;
}

/** The worker in the department of that name. */
export async function joinFirstStepsDepartment(name: string): Promise<void> {
  await sql`insert into public.department_members
      (department_id, business_id, user_id)
    select d.id, d.business_id, ${FIRST_STEPS_PEOPLE.worker.id}
    from public.departments d
    where d.business_id = ${FIRST_STEPS_BUSINESS.id} and d.name = ${name}`;
}

/**
 * A business of any kind just opened, for the console's checklist (closing
 * the pilot, PR 16): from the general template through `apply_template`
 * alone, as a business opened before the wizard asked about Shabbat, so no
 * answer is stored; no address, nobody in it, nothing set. Made afresh for
 * each test and gone after. Nobody signs in to it: the seeded platform admin
 * reads it from the console.
 */
export const SETUP_CARD_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000ef",
  slug: "setup-card-e2e",
  name: "עסק לכרטיס ההקמה",
} as const;

export async function openSetupCardBusiness(): Promise<void> {
  const business = SETUP_CARD_BUSINESS;
  await closeSetupCardBusiness();
  await sql`insert into public.businesses (id, slug, name, address, shabbat_city)
    values (${business.id}, ${business.slug}, ${business.name}, null, null)`;
  await sql`select public.apply_template(${business.id}, 'general')`;
}

/** The business gone with its records, when the test is done. */
export async function closeSetupCardBusiness(): Promise<void> {
  await deleteRealBusiness(SETUP_CARD_BUSINESS.id);
}

/**
 * What the team and the business set up meanwhile, each as it is stored: one
 * worker invited with no link made yet (a number no login has), two job
 * roles and one regular shift, Shabbat answered open, the clock's code on
 * and shown only at a station, with one running, and a week published.
 */
export async function setUpSetupCardBusiness(): Promise<void> {
  const id = SETUP_CARD_BUSINESS.id;
  await sql`insert into public.invites
      (business_id, phone, role, full_name, token_hash, expires_at, link_pending)
    values (${id}, '+972500000998', 'worker', 'ליאור הקמה',
      md5(random()::text) || md5(random()::text), now() + interval '14 days',
      true)`;
  await sql`update public.business_modules
    set settings = settings || ${sql.json({
      closedOnShabbat: false,
      positions: [
        { key: "front", name: "קבלה" },
        { key: "back", name: "תפעול" },
      ],
      shifts: [
        {
          key: "morning",
          name: "בוקר",
          days: [0, 1, 2, 3, 4],
          start: "09:00",
          end: "16:00",
          needed: 1,
        },
      ],
    })}::jsonb
    where business_id = ${id} and module_key = 'scheduling'`;
  await sql`update public.business_modules
    set settings = settings || ${sql.json({
      requirePunchCode: true,
      codeDisplay: "station",
    })}::jsonb
    where business_id = ${id} and module_key = 'time_clock'`;
  const tokenHash = createHash("sha256").update(randomBytes(32)).digest("hex");
  await sql`insert into public.clock_stations (business_id, name, token_hash)
    values (${id}, 'כניסה', ${tokenHash})`;
  await sql`insert into public.schedule_weeks
      (business_id, starts_on, availability_due_at, schedule_published_at)
    values (${id}, current_date, now(), now())`;
}

/**
 * The demo restaurant's menu as it starts (waiter mode P2): its orders,
 * items, categories and places deleted (the orders first: their lines point
 * at the items, and go with their orders), the sample menu written again
 * (private.seed_demo_order_taking, which only writes a menu that has no
 * category), taking orders on, as the local seed has it, and its sample
 * orders after it (private.seed_demo_orders, P3, which only writes them where
 * there are none). The orders go with the day's takeaway numbers
 * (`deleteDemoOrders`): a counter left behind would make the sample's own
 * insert of it fail, and the demo would open with no orders.
 */
export async function resetDemoMenu(): Promise<void> {
  await deleteDemoOrders();
  await sql`delete from public.menu_items where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from public.menu_categories where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from public.order_places where business_id = ${DEMO_RESTAURANT}`;
  await sql`select private.seed_demo_order_taking(${DEMO_RESTAURANT}::uuid)`;
  await sql`
    update public.business_modules set enabled = true
    where business_id = ${DEMO_RESTAURANT} and module_key = 'order_taking'`;
  await sql`select private.seed_demo_orders(${DEMO_RESTAURANT}::uuid)`;
}

/** The demo restaurant's orders and takeaway numbers gone (cascading to their rounds). */
async function deleteDemoOrders(): Promise<void> {
  await sql`delete from public.orders where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from private.order_day_counters where business_id = ${DEMO_RESTAURANT}`;
}

/**
 * The demo restaurant's orders as a reset leaves them (waiter mode P3's
 * sample: table 4 at the kitchen, table 7 ready at the bar, a takeaway),
 * whatever a test sent. The orders' version moves, so every phone reads
 * them again.
 */
export async function resetDemoOrders(): Promise<void> {
  await deleteDemoOrders();
  await sql`select private.seed_demo_orders(${DEMO_RESTAURANT}::uuid)`;
  await sql`select private.bump_order_version(${DEMO_RESTAURANT}::uuid)`;
}

/**
 * The lines of the open order at the demo restaurant's place of that name,
 * in the order they were sent, each with its choices by name and its unit
 * price as the send froze them (waiter mode P6).
 */
export async function demoLines(placeName: string): Promise<
  {
    name: string;
    choices: string[];
    unitAgorot: number;
    quantity: number;
  }[]
> {
  const rows = await sql<
    {
      name: string;
      choices: { optionName: string }[];
      unitAgorot: number;
      quantity: number;
    }[]
  >`
    select l.name, l.choices, l.unit_agorot as "unitAgorot", l.quantity
    from public.order_lines l
    join public.order_tickets t on t.id = l.ticket_id
    join public.order_rounds r on r.id = t.round_id
    join public.orders o on o.id = t.order_id
    join public.order_places p on p.id = o.place_id
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName}
    order by r.sent_at, t.position, l.position`;
  return rows.map((row) => ({
    ...row,
    choices: row.choices.map((choice) => choice.optionName),
  }));
}

/**
 * An item's groups of choices set as a manager's save would leave them, its
 * version and the menu's moved, so a phone holding the old ones reads them
 * changed with its next sync. A test that calls it ends with
 * `resetDemoMenu`.
 */
export async function setDemoItemGroups(
  itemName: string,
  groups: unknown[],
): Promise<void> {
  await sql`
    update public.menu_items
    set option_groups = ${JSON.stringify(groups)}::text::jsonb,
      version = version + 1
    where business_id = ${DEMO_RESTAURANT} and name = ${itemName}
      and archived_at is null`;
  await sql`select private.bump_menu_version(${DEMO_RESTAURANT}::uuid)`;
}
/** How many rounds the open order at the demo restaurant's place of that name has. */
export async function demoRounds(placeName: string): Promise<number> {
  const [row] = await sql<{ rounds: number }[]>`
    select count(r.*)::int as rounds
    from public.orders o
    join public.order_places p on p.id = o.place_id
    left join public.order_rounds r on r.order_id = o.id
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName}`;
  return row?.rounds ?? 0;
}

/**
 * The phones of who sent each round of the open order at the demo
 * restaurant's place of that name, oldest first (waiter mode P7: a round kept
 * on a shared phone goes as its own person, never as the next one).
 */
export async function demoRoundSenders(placeName: string): Promise<string[]> {
  const rows = await sql<{ phone: string | null }[]>`
    select p.phone
    from public.orders o
    join public.order_places pl on pl.id = o.place_id
    join public.order_rounds r on r.order_id = o.id
    left join public.profiles p on p.id = r.sent_by
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and pl.name = ${placeName}
    order by r.sent_at, r.id`;
  return rows.map((row) => row.phone ?? "");
}

/**
 * The newest ticket's status at the open order of the place of that name, for
 * the department of that key, or null when it has none.
 */
export async function demoTicketStatus(
  placeName: string,
  departmentKey: string,
): Promise<string | null> {
  const [row] = await sql<{ status: string }[]>`
    select t.status
    from public.order_tickets t
    join public.orders o on o.id = t.order_id
    join public.order_places p on p.id = o.place_id
    join public.departments d on d.id = t.department_id
    join public.order_rounds r on r.id = t.round_id
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName} and d.key = ${departmentKey}
    order by r.sent_at desc, t.position desc
    limit 1`;
  return row?.status ?? null;
}

/** Whether the line of that item at the open order of that place was taken back. */
export async function demoLineTakenBack(
  placeName: string,
  itemName: string,
): Promise<boolean | null> {
  const [row] = await sql<{ taken: boolean }[]>`
    select l.taken_back_at is not null as taken
    from public.order_lines l
    join public.order_tickets t on t.id = l.ticket_id
    join public.orders o on o.id = t.order_id
    join public.order_places p on p.id = o.place_id
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName} and l.name = ${itemName}
    order by l.position desc
    limit 1`;
  return row?.taken ?? null;
}

/**
 * Where the newest line of that item is at the open order of that place
 * (waiter mode P5): live, taken back, cancelled or on the house, with the
 * reason of a cancel or of the house; null when there is none.
 */
export async function demoLine(
  placeName: string,
  itemName: string,
): Promise<{
  state: "live" | "takenBack" | "cancelled" | "comped";
  reason: string | null;
} | null> {
  const [row] = await sql<
    {
      state: "live" | "takenBack" | "cancelled" | "comped";
      reason: string | null;
    }[]
  >`
    select
      case
        when l.taken_back_at is not null then 'takenBack'
        when l.cancelled_at is not null then 'cancelled'
        when l.comped_at is not null then 'comped'
        else 'live'
      end as state,
      coalesce(l.cancel_reason, l.comp_reason) as reason
    from public.order_lines l
    join public.order_tickets t on t.id = l.ticket_id
    join public.orders o on o.id = t.order_id
    join public.order_places p on p.id = o.place_id
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName} and l.name = ${itemName}
    order by l.position desc
    limit 1`;
  return row ?? null;
}

/** The status of the newest order at the demo restaurant's place of that name, or null. */
export async function demoOrderStatus(
  placeName: string,
): Promise<string | null> {
  const [row] = await sql<{ status: string }[]>`
    select o.status
    from public.orders o
    join public.order_places p on p.id = o.place_id
    where o.business_id = ${DEMO_RESTAURANT} and p.name = ${placeName}
    order by o.opened_at desc
    limit 1`;
  return row?.status ?? null;
}

/** The status of today's takeaway of that number at the demo restaurant, or null. */
export async function demoTakeawayStatus(
  takeaway: number,
): Promise<string | null> {
  const [row] = await sql<{ status: string }[]>`
    select o.status
    from public.orders o
    where o.business_id = ${DEMO_RESTAURANT} and o.takeaway_no = ${takeaway}
    order by o.opened_at desc
    limit 1`;
  return row?.status ?? null;
}

/** The name of the place an order of the demo restaurant is at now; null for a takeaway. */
export async function demoOrderPlaceName(
  orderId: string,
): Promise<string | null> {
  const [row] = await sql<{ name: string | null }[]>`
    select p.name
    from public.orders o
    left join public.order_places p on p.id = o.place_id
    where o.business_id = ${DEMO_RESTAURANT} and o.id = ${orderId}`;
  return row?.name ?? null;
}

/**
 * The open order at the demo restaurant's place of that name, on the
 * business day of now (P5). The seed opens table 4 six minutes before each
 * reset, so a reset in the minutes after the day turns (05:00 by default)
 * leaves it on the day before: "נסגרו היום" never lists it once closed, its
 * rounds name no sender, and it opens again no more. Its opening and its
 * rounds move together to the day's start at the earliest, so they keep
 * their order and stay in the past.
 */
export async function demoOrderToToday(placeName: string): Promise<void> {
  await sql`
    with target as (
      select o.id,
        greatest(
          o.opened_at,
          (private.order_business_day(o.business_id, now())::timestamp
            + private.order_day_ends(o.business_id)) at time zone b.timezone
        ) - o.opened_at as shift
      from public.orders o
      join public.order_places p on p.id = o.place_id
      join public.businesses b on b.id = o.business_id
      where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
        and p.name = ${placeName}
    ),
    rounds as (
      update public.order_rounds r
      set sent_at = r.sent_at + t.shift
      from target t
      where r.order_id = t.id
    )
    update public.orders o
    set day = private.order_business_day(o.business_id, now()),
      opened_at = o.opened_at + t.shift
    from target t
    where o.id = t.id`;
  await sql`select private.bump_order_version(${DEMO_RESTAURANT}::uuid)`;
}

/** The id of the open order at the demo restaurant's place of that name, or null. */
export async function demoOpenOrder(placeName: string): Promise<string | null> {
  const [row] = await sql<{ id: string }[]>`
    select o.id
    from public.orders o
    join public.order_places p on p.id = o.place_id
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName}`;
  return row?.id ?? null;
}

/** The demo restaurant's log of the orders since that moment, oldest first (P5). */
export async function demoOrderLog(
  since: Date,
): Promise<{ action: string; details: Record<string, unknown> }[]> {
  return sql<{ action: string; details: Record<string, unknown> }[]>`
    select a.action, a.details
    from public.audit_log a
    where a.business_id = ${DEMO_RESTAURANT} and a.action like 'order.%'
      and a.created_at >= ${since}
    order by a.created_at, a.id`;
}

/** Someone's open shift at the demo restaurant ended that many minutes ago. */
export async function endDemoEntry(
  phone: string,
  minutesAgo: number,
): Promise<void> {
  await sql`
    update public.time_entries e
    set clock_out = ${new Date(Date.now() - minutesAgo * 60_000)}::timestamptz
    from public.profiles p
    where e.business_id = ${DEMO_RESTAURANT} and e.user_id = p.id
      and p.phone = ${phone} and e.clock_out is null`;
}

export type DemoMenuItem = {
  priceAgorot: number;
  available: boolean;
  version: number;
  archived: boolean;
  category: string;
  department: string | null;
  groups: {
    id: string;
    min: number;
    max: number;
    options: { name: string; priceAgorot: number }[];
  }[];
};

/** The demo restaurant's live item by its name, or null. */
export async function demoMenuItem(name: string): Promise<DemoMenuItem | null> {
  const rows = await sql<DemoMenuItem[]>`
    select i.price_agorot as "priceAgorot", i.available, i.version,
      i.archived_at is not null as archived, c.name as category,
      d.key as department, i.option_groups as groups
    from public.menu_items i
    join public.menu_categories c on c.id = i.category_id
    left join public.departments d on d.id = i.department_id
    where i.business_id = ${DEMO_RESTAURANT} and i.name = ${name}
    order by i.archived_at nulls first, i.created_at desc
    limit 1`;
  return rows[0] ?? null;
}

/** How many live items of the demo restaurant go by this name. */
export async function demoMenuItemCount(name: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.menu_items
    where business_id = ${DEMO_RESTAURANT} and name = ${name}
      and archived_at is null`;
  return row?.count ?? 0;
}

/** The demo restaurant's live categories, in order, each with its department's key. */
export async function demoMenuCategories(): Promise<
  { name: string; department: string }[]
> {
  return await sql<{ name: string; department: string }[]>`
    select c.name, d.key as department
    from public.menu_categories c
    join public.departments d on d.id = c.department_id
    where c.business_id = ${DEMO_RESTAURANT} and c.archived_at is null
    order by c.position, c.created_at`;
}

/** The demo restaurant's live places' names, in order. */
export async function demoOrderPlaces(): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    select name from public.order_places
    where business_id = ${DEMO_RESTAURANT} and archived_at is null
    order by position, created_at`;
  return rows.map((row) => row.name);
}

/** The menu's rows of the demo restaurant's log since `since`, oldest first. */
export async function demoMenuLog(
  since: Date,
): Promise<{ action: string; actor: string | null; details: unknown }[]> {
  return await sql<
    { action: string; actor: string | null; details: unknown }[]
  >`
    select action, actor_id as actor, details from public.audit_log
    where business_id = ${DEMO_RESTAURANT} and action like 'menu.%'
      and created_at >= ${since}
    order by created_at, id`;
}

/** A template's own sentences, by key (20261120000100_order_taking_screens.sql). */
export async function templateWording(
  template: string,
): Promise<Record<string, string>> {
  const rows = await sql<{ key: string; sentence: string }[]>`
    select key, sentence from public.template_wording
    where template_key = ${template}`;
  return Object.fromEntries(rows.map((row) => [row.key, row.sentence]));
}

/** The user id of a seeded person by phone (E.164). */
export async function userIdOf(e164: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    select id from auth.users where phone = ${e164.replace(/^\+/, "")}`;
  if (!row) throw new Error(`No user for ${e164}`);
  return row.id;
}

/**
 * The demo restaurant's roles back on their defaults for running the menu,
 * and the lines that told their people it changed gone with them (a change
 * undone while its line is unread takes it away; one left half way doesn't).
 */
export async function clearDemoMenuRules(): Promise<void> {
  await sql`
    delete from public.role_permissions
    where business_id = ${DEMO_RESTAURANT} and perm = 'order_taking.edit'`;
  await sql`
    delete from public.notifications
    where business_id = ${DEMO_RESTAURANT} and kind = 'role.changed'
      and source_module = 'order_taking'`;
}

/**
 * The demo restaurant's own rule for a built-in role running the menu
 * (`order_taking.edit`), or null while the role is on its default, which
 * keeps no row.
 */
export async function demoMenuRule(role: string): Promise<boolean | null> {
  const rows = await sql<{ allowed: boolean }[]>`
    select allowed from public.role_permissions
    where business_id = ${DEMO_RESTAURANT} and role::text = ${role}
      and named_role is null and perm = 'order_taking.edit'`;
  return rows[0]?.allowed ?? null;
}

/**
 * A running kitchen's screen or till of the demo restaurant (waiter mode
 * P8a), as another device locked it: its kind, a kitchen's department by its
 * key, and a secret only the test holds, to set as a device's cookie.
 */
export async function addDemoOrderStation(station: {
  name: string;
  shows: "prep" | "till" | "clock_code";
  department?: string;
}): Promise<{ id: string; token: string }> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
  const [row] = await sql<{ id: string }[]>`
    insert into public.clock_stations (business_id, name, token_hash, shows, department_id)
    values (
      ${DEMO_RESTAURANT}, ${station.name}, ${tokenHash}, ${station.shows},
      (select d.id from public.departments d
       where d.business_id = ${DEMO_RESTAURANT} and d.key = ${station.department ?? ""})
    )
    returning id`;
  if (!row) throw new Error("no station was made");
  return { id: row.id, token };
}

export type DemoOrderStation = {
  name: string;
  shows: string;
  department: string | null;
  stopped: boolean;
  seen: boolean;
  lastAction: string | null;
};

/** The demo restaurant's kitchen's screens and tills, oldest first. */
export async function demoOrderStations(): Promise<DemoOrderStation[]> {
  return await sql<DemoOrderStation[]>`
    select s.name, s.shows, d.key as department, s.stopped_at is not null as stopped,
      s.last_seen_at is not null as seen, s.last_action as "lastAction"
    from public.clock_stations s
    left join public.departments d on d.id = s.department_id
    where s.business_id = ${DEMO_RESTAURANT} and s.shows <> 'clock_code'
    order by s.created_at`;
}

/**
 * The newest ticket of that department at the open order of that place:
 * its status, the station that made it ready by its name, and the person who
 * did, by phone.
 */
export async function demoTicketStation(
  placeName: string,
  departmentKey: string,
): Promise<{
  status: string;
  station: string | null;
  readyBy: string | null;
} | null> {
  const [row] = await sql<
    { status: string; station: string | null; readyBy: string | null }[]
  >`
    select t.status, s.name as station, pr.phone as "readyBy"
    from public.order_tickets t
    join public.orders o on o.id = t.order_id
    join public.order_places p on p.id = o.place_id
    join public.departments d on d.id = t.department_id
    join public.order_rounds r on r.id = t.round_id
    left join public.clock_stations s on s.id = t.ready_station
    left join public.profiles pr on pr.id = t.ready_by
    where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
      and p.name = ${placeName} and d.key = ${departmentKey}
    order by r.sent_at desc, t.position desc
    limit 1`;
  return row ?? null;
}

/**
 * The newest order at that place: its status, and the stations that closed
 * it and opened it again, by their names.
 */
export async function demoOrderStation(placeName: string): Promise<{
  status: string;
  closedBy: string | null;
  reopenedBy: string | null;
} | null> {
  const [row] = await sql<
    { status: string; closedBy: string | null; reopenedBy: string | null }[]
  >`
    select o.status, c.name as "closedBy", ro.name as "reopenedBy"
    from public.orders o
    join public.order_places p on p.id = o.place_id
    left join public.clock_stations c on c.id = o.closed_station
    left join public.clock_stations ro on ro.id = o.reopened_station
    where o.business_id = ${DEMO_RESTAURANT} and p.name = ${placeName}
    order by o.opened_at desc
    limit 1`;
  return row ?? null;
}

/** Whether the demo restaurant's item of that name is available, and which station changed it. */
export async function demoItemAvailability(
  name: string,
): Promise<{ available: boolean; station: string | null } | null> {
  const [row] = await sql<{ available: boolean; station: string | null }[]>`
    select i.available, s.name as station
    from public.menu_items i
    left join public.clock_stations s on s.id = i.available_station
    where i.business_id = ${DEMO_RESTAURANT} and i.name = ${name}
      and i.archived_at is null
    limit 1`;
  return row ?? null;
}

/**
 * Someone who takes orders cancels the newest line of that item at the open
 * order of that place, for the guest, as their phone would.
 */
export async function cancelDemoLine(
  phone: string,
  placeName: string,
  itemName: string,
): Promise<void> {
  await sql`
    select public.cancel_order_line(
      (select p.id from public.profiles p where p.phone = ${phone}),
      (select l.id from public.order_lines l
       join public.order_tickets t on t.id = l.ticket_id
       join public.orders o on o.id = t.order_id
       join public.order_places pl on pl.id = o.place_id
       where o.business_id = ${DEMO_RESTAURANT} and o.status = 'open'
         and pl.name = ${placeName} and l.name = ${itemName}
       order by l.position desc
       limit 1),
      'guest',
      true
    )`;
}

/** A ticket of that department at one of the demo restaurant's open orders, or null. */
export async function demoOpenTicket(
  departmentKey: string,
): Promise<string | null> {
  const [row] = await sql<{ id: string }[]>`
    select t.id from public.order_tickets t
    join public.departments d on d.id = t.department_id
    join public.orders o on o.id = t.order_id
    where t.business_id = ${DEMO_RESTAURANT} and d.key = ${departmentKey}
      and o.status = 'open'
    limit 1`;
  return row?.id ?? null;
}

// ---------------------------------------------------------------------------
// Waiter mode P8b: the lines about orders, "מוכן" and "המסך לא מחובר".

/** The newest ticket of that department at the open order of that place, in that business, or null. */
async function newestTicket(
  business: string,
  placeName: string,
  departmentKey: string,
): Promise<string | null> {
  const [row] = await sql<{ id: string }[]>`
    select t.id
    from public.order_tickets t
    join public.orders o on o.id = t.order_id
    join public.order_places p on p.id = o.place_id
    join public.departments d on d.id = t.department_id
    join public.order_rounds r on r.id = t.round_id
    where o.business_id = ${business} and o.status = 'open'
      and p.name = ${placeName} and d.key = ${departmentKey}
    order by r.sent_at desc, t.position desc
    limit 1`;
  return row?.id ?? null;
}

/** The demo restaurant's newest ticket of that department at the open order of that place. */
export async function demoTicketId(
  placeName: string,
  departmentKey: string,
): Promise<string | null> {
  return newestTicket(DEMO_RESTAURANT, placeName, departmentKey);
}

/**
 * Someone who prepares marks the demo restaurant's newest ticket of that
 * department at that place ready, through the function the app's "מוכן"
 * calls (which writes the sender's line). Its id.
 */
export async function readyDemoTicket(
  phone: string,
  placeName: string,
  departmentKey: string,
): Promise<string> {
  const ticket = await demoTicketId(placeName, departmentKey);
  if (!ticket)
    throw new Error(`no ticket at ${placeName} for ${departmentKey}`);
  await sql`select public.set_order_ticket_ready(
    (select p.id from public.profiles p where p.phone = ${phone}),
    ${ticket}::uuid, true)`;
  return ticket;
}

export type OrderLineState = { read: boolean; settled: boolean; push: string };

/** Someone's line of that kind about that ticket, in any business, or null. */
export async function orderLineOf(
  userId: string,
  kind: "order.ready" | "order.unseen",
  ticket: string,
): Promise<OrderLineState | null> {
  const [row] = await sql<OrderLineState[]>`
    select n.read_at is not null as read, n.resolved_at is not null as settled,
      n.push_state as push
    from public.notifications n
    where n.user_id = ${userId} and n.dedupe_key = ${`${kind}:${ticket}`}`;
  return row ?? null;
}

/** The same, for someone of the demo restaurant by phone. */
export async function demoOrderLine(
  phone: string,
  kind: "order.ready" | "order.unseen",
  ticket: string,
): Promise<OrderLineState | null> {
  return orderLineOf(await userIdOf(phone), kind, ticket);
}

/**
 * The newest round at the open order of that place sent that many minutes
 * earlier than it was, and the order opened no later: the minute job's 2
 * minutes, without waiting for them.
 */
async function ageRound(
  business: string,
  placeName: string,
  minutes: number,
): Promise<void> {
  await sql.begin(async (tx) => {
    const [round] = await tx<{ id: string; order_id: string }[]>`
      select r.id, r.order_id
      from public.order_rounds r
      join public.orders o on o.id = r.order_id
      join public.order_places p on p.id = o.place_id
      where o.business_id = ${business} and o.status = 'open'
        and p.name = ${placeName}
      order by r.sent_at desc
      limit 1`;
    if (!round) throw new Error(`no round at ${placeName}`);
    await tx`update public.order_rounds
      set sent_at = sent_at - make_interval(mins => ${minutes})
      where id = ${round.id}`;
    await tx`update public.orders o
      set opened_at = least(o.opened_at,
        (select r.sent_at from public.order_rounds r where r.id = ${round.id}))
      where o.id = ${round.order_id}`;
  });
}

/** The demo restaurant's newest round at that place, that many minutes older. */
export async function ageDemoRound(
  placeName: string,
  minutes: number,
): Promise<void> {
  await ageRound(DEMO_RESTAURANT, placeName, minutes);
}

/**
 * The minute job's "המסך לא מחובר" for that business, now: the job is off
 * locally and in CI (supabase/seed.sql). How many lines it wrote.
 */
export async function runOrderNotices(business: string): Promise<number> {
  const [row] = await sql<{ written: number }[]>`
    select private.run_order_notices(now(), ${business}::uuid) as written`;
  return row?.written ?? 0;
}

/**
 * What a kitchen's screen reads by its secret, as /station/prep asks: its
 * department's new tickets marked seen.
 */
export async function stationReads(token: string): Promise<void> {
  const hash = createHash("sha256").update(token, "utf8").digest("hex");
  await sql`select public.station_order_prep(${hash}, null, now())`;
}

/** The demo restaurant's lines about orders written since that moment gone. */
export async function clearOrderNoticesSince(since: Date): Promise<void> {
  await sql`delete from public.notifications
    where business_id = ${DEMO_RESTAURANT} and kind like 'order.%'
      and created_at >= ${since}::timestamptz`;
}

/**
 * A real restaurant of its own for "מוכן" on a phone (order-push.spec.ts),
 * which demo businesses never get: its owner, who takes orders, and a cook in
 * the kitchen (their numbers are in no other spec), a starter that goes to
 * the kitchen, and tables 4, 5 and 6. Made afresh each run.
 */
export const ORDER_PUSH_BUSINESS = "00000000-0000-4000-b000-0000000000ed";
export const ORDER_PUSH_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000991",
    name: "אלה הזמנות",
    local: "050-000-0991",
    e164: "+972500000991",
  },
  cook: {
    id: "00000000-0000-4000-a000-000000000992",
    name: "בן מטבח",
    local: "050-000-0992",
    e164: "+972500000992",
  },
} as const;
/** The restaurant's one starter, by name. */
export const ORDER_PUSH_ITEM = "חומוס";

export async function openOrderPushBusiness(): Promise<void> {
  const people = Object.values(ORDER_PUSH_PEOPLE);
  const id = ORDER_PUSH_BUSINESS;
  await deleteRealBusiness(id);
  await ensureLogins(people);
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(people.map((p) => p.id))}`;
  await sql`insert into public.businesses (id, slug, name)
    values (${id}, 'order-push-e2e', 'מסעדה להתראות')`;
  await sql`select public.apply_template(${id}, 'restaurant')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${id}, ${ORDER_PUSH_PEOPLE.owner.id}, 'owner'),
      (${id}, ${ORDER_PUSH_PEOPLE.cook.id}, 'worker')`;
  await sql`insert into public.business_modules (business_id, module_key, enabled)
    values (${id}, 'order_taking', true), (${id}, 'notifications', true)
    on conflict (business_id, module_key) do update set enabled = true`;
  await sql`insert into public.department_members (department_id, business_id, user_id)
    select d.id, d.business_id, ${ORDER_PUSH_PEOPLE.cook.id}::uuid
    from public.departments d
    where d.business_id = ${id} and d.key = 'kitchen'`;
  await sql`insert into public.menu_categories (business_id, name, department_id, position)
    select ${id}::uuid, 'ראשונות', d.id, 0
    from public.departments d
    where d.business_id = ${id} and d.key = 'kitchen'`;
  await sql`insert into public.menu_items (
      business_id, category_id, name, price_agorot, available, option_groups, position
    )
    select ${id}::uuid, c.id, ${ORDER_PUSH_ITEM}, 3200, true, '[]', 0
    from public.menu_categories c
    where c.business_id = ${id}`;
  await sql`insert into public.order_places (business_id, name, position)
    values (${id}, '4', 0), (${id}, '5', 1), (${id}, '6', 2)`;
  await sql`select private.bump_menu_version(${id}::uuid)`;
}

/** The restaurant's newest kitchen ticket at that table, or null. */
export async function orderPushTicket(
  placeName: string,
): Promise<string | null> {
  return newestTicket(ORDER_PUSH_BUSINESS, placeName, "kitchen");
}

/** The restaurant's newest round at that table, that many minutes older. */
export async function ageOrderPushRound(
  placeName: string,
  minutes: number,
): Promise<void> {
  await ageRound(ORDER_PUSH_BUSINESS, placeName, minutes);
}

/** A running kitchen's screen at the restaurant, whose secret nobody holds. */
export async function addOrderPushStation(): Promise<void> {
  const tokenHash = createHash("sha256")
    .update(randomUUID(), "utf8")
    .digest("hex");
  await sql`insert into public.clock_stations (business_id, name, token_hash, shows, department_id)
    select ${ORDER_PUSH_BUSINESS}::uuid, 'מטבח', ${tokenHash}, 'prep', d.id
    from public.departments d
    where d.business_id = ${ORDER_PUSH_BUSINESS} and d.key = 'kitchen'`;
}

/** Forget the restaurant and its people's devices, when the spec is done. */
export async function closeOrderPushBusiness(): Promise<void> {
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(Object.values(ORDER_PUSH_PEOPLE).map((p) => p.id))}`;
  await deleteRealBusiness(ORDER_PUSH_BUSINESS);
}

/*
 * The hiring file's lines in the activity log (profile H4). The module is off
 * in the demo restaurant and its files are made up, so the spec writes the
 * log's rows as the file's functions would: a holder's change of Noa's ID
 * and a refused view of her file, never a value.
 */
const FILE_ROWS = {
  noa: "00000000-0000-4000-a000-000000000003",
  shiran: "00000000-0000-4000-a000-000000000002",
  galit: "00000000-0000-4000-a000-000000000014",
};

/** Two of the file's rows in the demo restaurant's log: their ids, to take away. */
export async function logFileRows(): Promise<number[]> {
  const rows = await sql<{ id: number }[]>`
    insert into public.audit_log (business_id, actor_id, action, details)
    values
      (${DEMO_RESTAURANT}, ${FILE_ROWS.galit}, 'employee.details',
        ${sql.json({ person: FILE_ROWS.noa, fields: ["identity"] })}),
      (${DEMO_RESTAURANT}, ${FILE_ROWS.shiran}, 'employee.view_denied',
        ${sql.json({ person: FILE_ROWS.noa, fields: ["file"], reason: "not_holder" })})
    returning id`;
  return rows.map((row) => row.id);
}

/**
 * Takes those rows away again: the log is kept
 * (20261110000100_hours_kept.sql), so only a purge that names the business
 * deletes from it, for this transaction.
 */
export async function clearFileRows(ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return;
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.audit_log a
      where a.business_id = ${DEMO_RESTAURANT} and a.id in ${tx([...ids])}`;
  });
}

/*
 * The worker's own file (profile H5a). The local demo restaurant takes file
 * writes ("fileWrites": true in supabase/seed.sql), and e2e/employee-file.spec.ts
 * switches the module on for its tests alone. Each test starts the person's
 * file empty and puts the made-up one back after (`private.seed_demo_files`,
 * which writes only what is missing). Local database only, as postgres; what
 * is read back is the plain columns, never a sealed value.
 */

/**
 * The person's file in the demo restaurant gone, as if they had never filled
 * it: its years, the emergency contact, the file and its key, their step-ups
 * (the bank's, and a holder's files' in the database), the file's log rows
 * about them, the minor's day payroll keeps, their
 * phone changes (`notePhoneChange`), and their form of address and
 * language. The file's rows and the log are kept, so only a purge that
 * names the business deletes them, for this transaction.
 */
export async function clearDemoFile(userId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.employee_tax_years
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    await tx`delete from public.member_emergency_contacts
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    await tx`delete from public.employee_details
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    await tx`delete from private.person_keys
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    await tx`delete from private.step_ups where user_id = ${userId}`;
    await tx`delete from private.file_step_ups where user_id = ${userId}`;
    await tx`delete from private.phone_changes where user_id = ${userId}`;
    await tx`delete from public.audit_log
      where business_id = ${DEMO_RESTAURANT}
        and action like 'employee.%'
        and (actor_id = ${userId} or details ->> 'person' = ${userId})`;
    await tx`update public.member_payroll_details set youth_until = null
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    await tx`update public.profiles set address_form = null, locale = 'he'
      where id = ${userId}`;
  });
}

/**
 * A change of the person's number `daysAgo`, as the trigger on auth.users
 * notes one (`private.phone_changes`): the bank waits a week after it.
 * `clearDemoFile` takes it back.
 */
export async function notePhoneChange(
  userId: string,
  daysAgo: number,
): Promise<void> {
  await sql`insert into private.phone_changes (user_id, changed_at)
    values (${userId}, now() - make_interval(days => ${daysAgo}::int))`;
}

/** How many sign-in codes went to a number since a moment: none in a hold. */
export async function codesSentSince(
  phone: string,
  since: Date,
): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    select count(*)::int as count from dev.sms_codes
    where phone = ${phone} and created_at >= ${since}`;
  return rows[0]?.count ?? 0;
}

/** The person's made-up file back, as the demo starts with it. */
export async function restoreDemoFile(userId: string): Promise<void> {
  await clearDemoFile(userId);
  await sql`select private.seed_demo_files(${DEMO_RESTAURANT})`;
}

/**
 * When the person's account for wages last changed in the demo restaurant,
 * `daysAgo`, waiting for nobody (H5b: Today tells a change for 14 days).
 * `restoreDemoFile` puts the made-up file back, its change 60 days ago.
 */
export async function setDemoBankChanged(
  userId: string,
  daysAgo: number,
): Promise<void> {
  await sql`update public.employee_details
    set bank_changed_at = now() - make_interval(days => ${daysAgo}::int),
      bank_review = null
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
}

export type DemoFileFacts = {
  idKind: string | null;
  /** The first byte of the sealed ID: 1 for a value sealed in server code. */
  idByte: number | null;
  bankCode: number | null;
  bankBranch: number | null;
  bankReview: string | null;
  bankByte: number | null;
  pensionAnswer: string | null;
  submitted: boolean;
  /**
   * This year's 101, as the person marked it, beside the details: the form
   * can be marked with no details row at all (`set_tax_year_status` writes
   * only its own), and then there are no facts; `demoTaxYear` reads it
   * alone.
   */
  form101: string | null;
  /** And the way it was marked by: on paper, or at an approved system's link. */
  form101Route: string | null;
  /** The first byte of the sealed emergency contact and work language: 1 when sealed in server code. */
  emergencyByte: number | null;
  workLanguageByte: number | null;
};

/**
 * The person's latest 101 in the demo restaurant, as they marked it, by its
 * own row (`public.employee_tax_years`), whether or not the file holds any
 * details. Null for none.
 */
export async function demoTaxYear(
  userId: string,
): Promise<{ status: string; route: string | null } | null> {
  const rows = await sql<{ status: string; route: string | null }[]>`
    select y.status, y.route from public.employee_tax_years y
    where y.business_id = ${DEMO_RESTAURANT} and y.user_id = ${userId}
    order by y.tax_year desc limit 1`;
  return rows[0] ?? null;
}

/** What the person's file holds, by its plain columns only. Null for none. */
export async function demoFileFacts(
  userId: string,
): Promise<DemoFileFacts | null> {
  const rows = await sql<DemoFileFacts[]>`
    select e.id_kind as "idKind",
      case when e.id_enc is null then null else get_byte(e.id_enc, 0) end as "idByte",
      e.bank_code::int as "bankCode",
      e.bank_branch::int as "bankBranch",
      e.bank_review as "bankReview",
      case when e.bank_account_enc is null then null
        else get_byte(e.bank_account_enc, 0) end as "bankByte",
      e.pension_answer as "pensionAnswer",
      e.submitted_at is not null as submitted,
      (select y.status from public.employee_tax_years y
        where y.business_id = e.business_id and y.user_id = e.user_id
        order by y.tax_year desc limit 1) as "form101",
      (select y.route from public.employee_tax_years y
        where y.business_id = e.business_id and y.user_id = e.user_id
        order by y.tax_year desc limit 1) as "form101Route",
      (select get_byte(c.contact_enc, 0) from public.member_emergency_contacts c
        where c.business_id = e.business_id and c.user_id = e.user_id) as "emergencyByte",
      case when e.work_language_enc is null then null
        else get_byte(e.work_language_enc, 0) end as "workLanguageByte"
    from public.employee_details e
    where e.business_id = ${DEMO_RESTAURANT} and e.user_id = ${userId}`;
  return rows[0] ?? null;
}

/** The file's change rows about the person in the log: what they name. */
export async function demoFileLog(userId: string): Promise<unknown[]> {
  const rows = await sql<{ details: unknown }[]>`
    select details from public.audit_log
    where business_id = ${DEMO_RESTAURANT}
      and action = 'employee.details'
      and details ->> 'person' = ${userId}
    order by id`;
  return rows.map((row) => row.details);
}

/*
 * A worker who left reads their old file (profile H5c,
 * e2e/employee-file-past.spec.ts): a former worker of the local demo
 * restaurant, which takes file writes, taken off its team 40 days ago with a
 * made-up file of their own (`seed_demo_files` writes only the active
 * people's), and a second business of their own for the profile's way in.
 * Their ids, numbers and slug are in no other spec. Local database only, as
 * postgres; the file is written as the demo's seed writes one, in the demo
 * format, and everything of it goes again after each test.
 */
export const PAST_PEOPLE = {
  former: {
    id: "00000000-0000-4000-a000-000000000996",
    name: "עדי לשעבר",
    local: "050-000-0996",
    e164: "+972500000996",
  },
  owner: {
    id: "00000000-0000-4000-a000-000000000997",
    name: "מור עסק חדש",
    local: "050-000-0997",
    e164: "+972500000997",
  },
} as const;

export const PAST_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000ee",
  slug: "past-file-e2e",
  name: "עסק חדש לעדי",
} as const;

/** The former worker off the demo restaurant's team, with their old file. */
export async function openPastJob(): Promise<void> {
  const former = PAST_PEOPLE.former.id;
  await closePastJob();
  await ensureLogins([PAST_PEOPLE.former]);
  await sql.begin(async (tx) => {
    await tx`insert into public.memberships
        (business_id, user_id, role, active, left_at)
      values (${DEMO_RESTAURANT}, ${former}, 'worker', false,
        now() - interval '40 days')`;
    await tx`insert into public.employee_details (
        business_id, user_id, legal_first_name, legal_last_name, birth_date,
        id_kind, id_enc, id_hint, city_code, address_enc, email_enc,
        bank_code, bank_branch, bank_account_enc, bank_account_hint,
        bank_holder_kind, bank_instruction_at, bank_instruction_version,
        bank_changed_at, pension_answer, pension_fund, pension_answered_at,
        submitted_at, updated_by
      )
      values (
        ${DEMO_RESTAURANT}, ${former}, 'עדי', 'לשעבר', '1993-04-12',
        'il', private.demo_sealed('000000018'), '0018',
        5000, private.demo_sealed(jsonb_build_object(
          'kind', 'street', 'street', 'רחוב הדגמה', 'number', '7')::text),
        private.demo_sealed('adi@demo.conceptapp.invalid'),
        12, 600, private.demo_sealed('100001'), '0001',
        'self', now() - interval '50 days', 'v1',
        now() - interval '50 days', 'existing', 'harel',
        now() - interval '50 days', now() - interval '50 days',
        (select m.user_id from public.memberships m
          where m.business_id = ${DEMO_RESTAURANT} and m.role = 'owner'
            and m.active
          order by m.created_at limit 1)
      )`;
    await tx`insert into public.employee_tax_years
        (business_id, user_id, tax_year, status, route)
      values (${DEMO_RESTAURANT}, ${former},
        extract(year from (now() at time zone 'Asia/Jerusalem'))::smallint,
        'handed_in', 'print')`;
    await tx`insert into public.member_emergency_contacts
        (business_id, user_id, contact_enc)
      values (${DEMO_RESTAURANT}, ${former}, private.demo_sealed(
        jsonb_build_object('name', 'איש קשר להדגמה',
          'phone', '+972500000999')::text))`;
  });
  await setPastLocale("he");
}

/** The former worker on the team of a business of their own now, from the shop's template. */
export async function openPastJobElsewhere(): Promise<void> {
  await openRealBusiness({
    ...PAST_BUSINESS,
    owner: PAST_PEOPLE.owner,
    worker: PAST_PEOPLE.former,
  });
}

/** The language the former worker chose (`profiles.locale`): the old file follows it. */
export async function setPastLocale(locale: "he" | "en"): Promise<void> {
  await sql`update public.profiles set locale = ${locale}
    where id = ${PAST_PEOPLE.former.id}`;
}

/** The file's rows in the demo restaurant's log by or about the former worker: their own read and reveal write none. */
export async function pastFileLog(): Promise<number> {
  const former = PAST_PEOPLE.former.id;
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${DEMO_RESTAURANT} and action like 'employee.%'
      and (actor_id = ${former} or details ->> 'person' = ${former})`;
  return row?.count ?? 0;
}

/**
 * Everything of the former worker in the demo restaurant gone, and their
 * own business. The file's rows, the log and the employment periods are
 * kept, so only a purge that names the business deletes them, for this
 * transaction, and they go before the membership they hold.
 */
export async function closePastJob(): Promise<void> {
  const former = PAST_PEOPLE.former.id;
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.employee_tax_years
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from public.member_emergency_contacts
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from public.employee_details
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from private.person_keys
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from public.audit_log
      where business_id = ${DEMO_RESTAURANT}
        and (actor_id = ${former} or details ->> 'person' = ${former})`;
    await tx`delete from public.member_wages
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from public.member_payroll_details
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from public.employment_periods
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
    await tx`delete from public.memberships
      where business_id = ${DEMO_RESTAURANT} and user_id = ${former}`;
  });
  await deleteRealBusiness(PAST_BUSINESS.id);
}

/*
 * The holders' view of the file (profile H6a). The owner and the accountant
 * confirm the duties, open the files by an SMS code and reveal numbers, all
 * in the demo restaurant, so each test starts with no confirmation and ends
 * with Noa's and Yoav's made-up files back (`restoreDemoFile`, which also
 * takes away the log's rows about them). Local database only, as postgres.
 */

/**
 * No holder in the demo restaurant has confirmed the duties, or has its
 * files open in the database (20261127000400_file_step_up.sql): their
 * confirmations, their step-ups and their `employee.ack` rows go, under the
 * purge that names the business, for this transaction.
 */
export async function clearDemoFileAcks(): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from private.file_acknowledgements
      where business_id = ${DEMO_RESTAURANT}`;
    await tx`delete from private.file_step_ups
      where business_id = ${DEMO_RESTAURANT}`;
    await tx`delete from public.audit_log
      where business_id = ${DEMO_RESTAURANT} and action = 'employee.ack'`;
  });
}

/**
 * A holder's files open in the database (20261127000400_file_step_up.sql):
 * the business and the sign-in of each, newest first.
 */
export async function fileStepUpsOf(
  userId: string,
): Promise<{ businessId: string; sessionId: string }[]> {
  return await sql<{ businessId: string; sessionId: string }[]>`
    select business_id as "businessId", session_id as "sessionId"
    from private.file_step_ups
    where user_id = ${userId}
    order by active_at desc`;
}

class RolledBack extends Error {}

/**
 * What `userId`'s token on the sign-in `sessionId` gets asking the database
 * for `personId`'s file itself, past the app's screens (PostgREST sets the
 * claims so): `holder`, `self`, or why not. In a transaction that is
 * always rolled back, so its log row goes with it.
 */
export async function readFileAs(
  userId: string,
  sessionId: string,
  businessId: string,
  personId: string,
): Promise<string> {
  let said = "nothing";
  try {
    await sql.begin(async (tx) => {
      const claims = {
        sub: userId,
        role: "authenticated",
        session_id: sessionId,
      };
      await tx`select set_config('request.jwt.claims', ${JSON.stringify(claims)}, true)`;
      await tx`set local role authenticated`;
      const [row] = await tx<{ said: string | null }[]>`
        select coalesce(x.f ->> 'reason', x.f ->> 'access') as said
        from (select public.employee_file(${businessId}, ${personId}) as f) as x`;
      said = row?.said ?? "nothing";
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
  return said;
}

/** The person's phone changes gone, `notePhoneChange`'s among them. */
export async function clearPhoneChanges(userId: string): Promise<void> {
  await sql`delete from private.phone_changes where user_id = ${userId}`;
}

export type FileGap = "identity" | "address" | "bank" | "pension";

/**
 * Parts of the person's file in the demo restaurant gone, each group's plain
 * and sealed columns together, as the table's checks keep them.
 * `restoreDemoFile` puts the made-up file back.
 */
export async function setDemoFileGaps(
  userId: string,
  groups: readonly FileGap[],
): Promise<void> {
  for (const group of groups) {
    if (group === "identity") {
      await sql`update public.employee_details set legal_first_name = null,
        legal_last_name = null, birth_date = null, id_kind = null, id_enc = null,
        id_hint = null, id_country = null, id_expires_on = null, id_name_enc = null
        where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    } else if (group === "address") {
      await sql`update public.employee_details set city_code = null,
        address_enc = null
        where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    } else if (group === "bank") {
      await sql`update public.employee_details set bank_code = null,
        bank_branch = null, bank_account_enc = null, bank_account_hint = null,
        bank_holder_kind = null, bank_holder_enc = null,
        bank_instruction_at = null, bank_instruction_version = null,
        bank_changed_at = null, bank_review = null
        where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    } else {
      await sql`update public.employee_details set pension_answer = null,
        pension_fund = null, pension_answered_at = null
        where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    }
  }
}

/** What the `employee.view` rows by `actorId` about `personId` name, oldest first. */
export async function demoFileViews(
  actorId: string,
  personId: string,
): Promise<unknown[]> {
  const rows = await sql<{ details: unknown }[]>`
    select details from public.audit_log
    where business_id = ${DEMO_RESTAURANT}
      and action = 'employee.view'
      and actor_id = ${actorId}
      and details ->> 'person' = ${personId}
    order by id`;
  return rows.map((row) => row.details);
}

/** How many of the file's view rows, refused or not, `actorId` has in the demo restaurant. */
export async function demoFileReadsBy(actorId: string): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    select count(*)::int as count from public.audit_log
    where business_id = ${DEMO_RESTAURANT}
      and actor_id = ${actorId}
      and action in ('employee.view', 'employee.view_denied')`;
  return rows[0]?.count ?? 0;
}

/** The person's account waiting for a holder to look at it, or not. */
export async function setDemoBankReview(
  userId: string,
  review: "new" | "warned" | "disputed" | null,
): Promise<void> {
  await sql`update public.employee_details set bank_review = ${review}
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
}

/*
 * What a holder does in a file (profile H6b, e2e/employee-file-holders.spec.ts):
 * the marks "נמסר ישירות לשכר" and the log's rows read back by their names
 * and actors only, an account changed again meanwhile, a row of the log
 * written as the functions write it, the open period's start moved for a
 * pension whose day passed, and a minor's 18th birthday. Local database
 * only, as postgres; `restoreDemoFile` takes back the file, its log rows and
 * the 18th birthday, and each test puts the period back itself.
 */

/** The parts of the person's file marked "נמסר ישירות לשכר", in order. */
export async function demoDirectGroups(userId: string): Promise<string[]> {
  const rows = await sql<{ groups: string[] }[]>`
    select direct_groups as groups from public.employee_details
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
  return rows[0]?.groups ?? [];
}

/**
 * The parts of the person's file marked "נמסר ישירות לשכר" set behind an
 * open screen, as another holder's press would leave them (no log row).
 */
export async function setDemoDirectGroups(
  userId: string,
  groups: readonly string[],
): Promise<void> {
  await sql`update public.employee_details
    set direct_groups = array(
      select jsonb_array_elements_text(${sql.json([...groups])}::jsonb)
    )
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
}

/** The person's account changed again just now, waiting for a holder. */
export async function bumpDemoBankChange(userId: string): Promise<void> {
  await sql`update public.employee_details
    set bank_changed_at = now(), bank_review = 'new'
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
}

/** The file's rows about the person, oldest first: what was written, and by whom. */
export async function demoFileActions(
  personId: string,
): Promise<{ action: string; actor: string | null }[]> {
  return sql<{ action: string; actor: string | null }[]>`
    select action, actor_id as actor from public.audit_log
    where business_id = ${DEMO_RESTAURANT}
      and action like 'employee.%'
      and details ->> 'person' = ${personId}
    order by id`;
}

/** One row of the file's log, as the database's functions write it. */
export async function logDemoFileRow(
  actorId: string,
  action: string,
  details: Record<string, string | string[]>,
): Promise<void> {
  await sql`insert into public.audit_log (business_id, actor_id, action, details)
    values (${DEMO_RESTAURANT}, ${actorId}, ${action}, ${sql.json(details)})`;
}

/**
 * The person's open employment period started `daysAgo`: its first day as
 * it was, for `restoreDemoPeriodStart`. Periods are written by functions
 * only; the database's owner may move one.
 */
export async function setDemoPeriodStart(
  userId: string,
  daysAgo: number,
): Promise<string> {
  const [open] = await sql<{ id: string; startedOn: string }[]>`
    select id, started_on::text as "startedOn" from public.employment_periods
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}
      and ended_on is null`;
  if (!open) throw new Error("no open period");
  await sql`update public.employment_periods
    set started_on = current_date - ${daysAgo}::int
    where id = ${open.id}`;
  return open.startedOn;
}

export async function restoreDemoPeriodStart(
  userId: string,
  startedOn: string,
): Promise<void> {
  await sql`update public.employment_periods set started_on = ${startedOn}::date
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}
      and ended_on is null`;
}

/**
 * The person a minor in the demo restaurant (H6b-2): their birth date in
 * the file, and their 18th birthday as payroll keeps it. Whether they had
 * payroll details before, for `clearDemoMinor`.
 */
export async function setDemoMinor(
  userId: string,
  birthDate: string,
): Promise<boolean> {
  const [had] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.member_payroll_details
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
  await sql`update public.employee_details set birth_date = ${birthDate}::date
    where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
  await sql`insert into public.member_payroll_details (business_id, user_id, youth_until)
    values (${DEMO_RESTAURANT}, ${userId}, (${birthDate}::date + interval '18 years')::date)
    on conflict (business_id, user_id) do update set youth_until = excluded.youth_until`;
  return (had?.n ?? 0) > 0;
}

/** The person's payroll details as they were before `setDemoMinor`. */
export async function clearDemoMinor(
  userId: string,
  hadDetails: boolean,
): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    if (hadDetails) {
      await tx`update public.member_payroll_details set youth_until = null
        where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    } else {
      await tx`delete from public.member_payroll_details
        where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
    }
  });
}

/** The person's 101s gone, as if none was handed in (`restoreDemoFile` puts them back). */
export async function clearDemoTaxYears(userId: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.employee_tax_years
      where business_id = ${DEMO_RESTAURANT} and user_id = ${userId}`;
  });
}

/**
 * Days away start with none at the demo restaurant (known issue 19): they
 * are kept as hours are (20261127000700_absences.sql), so only a purge that
 * names the business deletes them, for this transaction, and only theirs.
 */
export async function clearDemoAbsences(): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select set_config('ca.records_purge', ${DEMO_RESTAURANT}, true)`;
    await tx`delete from public.absences a
      where a.business_id = ${DEMO_RESTAURANT}`;
  });
}

/**
 * Records days away for someone at the demo restaurant as its manager,
 * Shiran, through public.record_absence, so the log has its row. Returns the
 * record's id.
 */
export async function recordDemoAbsence(
  personId: string,
  kind: "vacation" | "sick" | "reserve" | "other",
  from: string,
  to: string,
): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    select public.record_absence(${DEMO_MANAGER}::uuid, ${DEMO_RESTAURANT}::uuid,
      ${personId}::uuid, ${kind}, ${from}::date, ${to}::date) as id`;
  if (!row) throw new Error("no day away was recorded");
  return row.id;
}

/** Someone's days away at the demo restaurant, live and removed, oldest first. */
export async function demoAbsences(personId: string): Promise<
  {
    kind: string;
    from: string;
    to: string;
    note: string | null;
    removed: boolean;
  }[]
> {
  return sql`
    select a.kind, a.from_day::text as from, a.to_day::text as to, a.note,
      a.removed_at is not null as removed
    from public.absences a
    where a.business_id = ${DEMO_RESTAURANT} and a.user_id = ${personId}::uuid
    order by a.recorded_at, a.id`;
}

/**
 * "עוד לא קיבלו קישור" (inviting from a list, part 2): a real business the
 * console's wizard opens for each screen size, through the function it calls
 * (`public.create_business`, as the seeded platform admin), with its owner
 * and three of the staff, every invite saved with no link. The owner's link
 * is then made as the console's "יצירת קישור" makes one
 * (`public.issue_invite_link`), for the owner to join through. Fictional
 * numbers of their own block (050-000-744x to 746x), in no other spec.
 */
export const PENDING_LINKS = {
  phone: {
    slug: "pending-links-e2e-phone",
    name: "עסק בלי קישורים טלפון",
    owner: { name: "שני בעלים", local: "050-000-7440", e164: "+972500007440" },
    staff: [
      {
        name: "אביב ממתין",
        local: "050-000-7441",
        e164: "+972500007441",
        role: "worker",
      },
      {
        name: "בר ממתינה",
        local: "050-000-7442",
        e164: "+972500007442",
        role: "manager",
      },
      {
        name: "גיל ממתין",
        local: "050-000-7443",
        e164: "+972500007443",
        role: "worker",
      },
    ],
  },
  tablet: {
    slug: "pending-links-e2e-tablet",
    name: "עסק בלי קישורים טאבלט",
    owner: { name: "שני בעלים", local: "050-000-7450", e164: "+972500007450" },
    staff: [
      {
        name: "אביב ממתין",
        local: "050-000-7451",
        e164: "+972500007451",
        role: "worker",
      },
      {
        name: "בר ממתינה",
        local: "050-000-7452",
        e164: "+972500007452",
        role: "manager",
      },
      {
        name: "גיל ממתין",
        local: "050-000-7453",
        e164: "+972500007453",
        role: "worker",
      },
    ],
  },
  desktop: {
    slug: "pending-links-e2e-desktop",
    name: "עסק בלי קישורים מחשב",
    owner: { name: "שני בעלים", local: "050-000-7460", e164: "+972500007460" },
    staff: [
      {
        name: "אביב ממתין",
        local: "050-000-7461",
        e164: "+972500007461",
        role: "worker",
      },
      {
        name: "בר ממתינה",
        local: "050-000-7462",
        e164: "+972500007462",
        role: "manager",
      },
      {
        name: "גיל ממתין",
        local: "050-000-7463",
        e164: "+972500007463",
        role: "worker",
      },
    ],
  },
} as const;

export type PendingLinksBusiness =
  (typeof PENDING_LINKS)[keyof typeof PENDING_LINKS];

/** The seeded platform admin (supabase/seed.sql), who opens businesses. */
const SEEDED_PLATFORM_ADMIN = "00000000-0000-4000-a000-000000000005";

/** The business's id, or null when it isn't there. */
async function businessIdBySlug(slug: string): Promise<string | null> {
  const [row] = await sql<{ id: string }[]>`
    select id from public.businesses where slug = ${slug}`;
  return row?.id ?? null;
}

/**
 * The business opened afresh by the wizard's function, an earlier run's gone
 * first with its records, and the owner's link made by the console's. Returns
 * the owner's token, as /join/<token> takes it.
 */
export async function openPendingLinksBusiness(
  business: PendingLinksBusiness,
): Promise<string> {
  await closePendingLinksBusiness(business);
  const staff = [
    { name: business.owner.name, phone: business.owner.e164, role: "owner" },
    ...business.staff.map((p) => ({
      name: p.name,
      phone: p.e164,
      role: p.role,
    })),
  ];
  await sql`select public.create_business(${SEEDED_PLATFORM_ADMIN}::uuid,
    ${business.name}, ${business.slug}, null, '#0f766e', 'general',
    ${sql.json(staff)}::jsonb)`;
  const token = randomBytes(32).toString("base64url");
  await sql`select public.issue_invite_link(${SEEDED_PLATFORM_ADMIN}::uuid,
    (select i.id from public.invites i join public.businesses b
      on b.id = i.business_id
      where b.slug = ${business.slug} and i.phone = ${business.owner.e164}
        and i.claimed_at is null),
    ${createHash("sha256").update(token, "utf8").digest("hex")})`;
  return token;
}

/** The business gone with its records, when the test is done. */
export async function closePendingLinksBusiness(
  business: PendingLinksBusiness,
): Promise<void> {
  const id = await businessIdBySlug(business.slug);
  if (id) await deleteRealBusiness(id);
}

/** Its invites by number: whether each has no link yet, and is still open. */
export async function pendingLinkStates(business: {
  slug: string;
}): Promise<Record<string, { pending: boolean; open: boolean }>> {
  const rows = await sql<{ phone: string; pending: boolean; open: boolean }[]>`
    select i.phone, i.link_pending as pending, i.claimed_at is null as open
    from public.invites i join public.businesses b on b.id = i.business_id
    where b.slug = ${business.slug}`;
  return Object.fromEntries(
    rows.map((row) => [row.phone, { pending: row.pending, open: row.open }]),
  );
}

/** The person's role in the business, or null when not an active member. */
export async function roleIn(
  business: PendingLinksBusiness,
  phone: string,
): Promise<string | null> {
  const [row] = await sql<{ role: string }[]>`
    select m.role::text as role from public.memberships m
    join public.businesses b on b.id = m.business_id
    join public.profiles p on p.id = m.user_id
    where b.slug = ${business.slug} and p.phone = ${phone} and m.active`;
  return row?.role ?? null;
}

/** How many notifications anyone in the business has. */
export async function notificationsIn(business: {
  slug: string;
}): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from public.notifications n
    join public.businesses b on b.id = n.business_id
    where b.slug = ${business.slug}`;
  return row?.count ?? 0;
}

/**
 * The console's people import (inviting from a list, part 4): one real
 * business per screen size, opened by the wizard's own function, so it takes
 * invites as a demo never does here. Its owner is on its team already (a
 * login of their own), the wizard saved its accountant's invite with no
 * link, and the list holds five people (050-000-78xx, apart from every
 * other spec's). Nobody here is ever sent anything.
 */
export const CONSOLE_IMPORT = {
  phone: {
    slug: "console-import-e2e-phone",
    name: "חנות מרשימה טלפון",
    owner: {
      id: "00000000-0000-4000-a000-000000007800",
      name: "נגה בעלים",
      local: "050-000-7800",
      e164: "+972500007800",
    },
    accountant: {
      name: "עמוס חשבונות",
      local: "050-000-7801",
      e164: "+972500007801",
    },
    people: [
      {
        name: "אלה מנהלת",
        local: "050-000-7802",
        e164: "+972500007802",
        role: "manager",
      },
      {
        name: "בני מהרשימה",
        local: "050-000-7803",
        e164: "+972500007803",
        role: "worker",
      },
      {
        name: "גלית מהרשימה",
        local: "050-000-7804",
        e164: "+972500007804",
        role: "worker",
      },
      {
        name: "דור מהרשימה",
        local: "050-000-7805",
        e164: "+972500007805",
        role: "worker",
      },
      {
        name: "הילה מהרשימה",
        local: "050-000-7806",
        e164: "+972500007806",
        role: "worker",
      },
    ],
  },
  tablet: {
    slug: "console-import-e2e-tablet",
    name: "חנות מרשימה טאבלט",
    owner: {
      id: "00000000-0000-4000-a000-000000007810",
      name: "נגה בעלים",
      local: "050-000-7810",
      e164: "+972500007810",
    },
    accountant: {
      name: "עמוס חשבונות",
      local: "050-000-7811",
      e164: "+972500007811",
    },
    people: [
      {
        name: "אלה מנהלת",
        local: "050-000-7812",
        e164: "+972500007812",
        role: "manager",
      },
      {
        name: "בני מהרשימה",
        local: "050-000-7813",
        e164: "+972500007813",
        role: "worker",
      },
      {
        name: "גלית מהרשימה",
        local: "050-000-7814",
        e164: "+972500007814",
        role: "worker",
      },
      {
        name: "דור מהרשימה",
        local: "050-000-7815",
        e164: "+972500007815",
        role: "worker",
      },
      {
        name: "הילה מהרשימה",
        local: "050-000-7816",
        e164: "+972500007816",
        role: "worker",
      },
    ],
  },
  desktop: {
    slug: "console-import-e2e-desktop",
    name: "חנות מרשימה מחשב",
    owner: {
      id: "00000000-0000-4000-a000-000000007820",
      name: "נגה בעלים",
      local: "050-000-7820",
      e164: "+972500007820",
    },
    accountant: {
      name: "עמוס חשבונות",
      local: "050-000-7821",
      e164: "+972500007821",
    },
    people: [
      {
        name: "אלה מנהלת",
        local: "050-000-7822",
        e164: "+972500007822",
        role: "manager",
      },
      {
        name: "בני מהרשימה",
        local: "050-000-7823",
        e164: "+972500007823",
        role: "worker",
      },
      {
        name: "גלית מהרשימה",
        local: "050-000-7824",
        e164: "+972500007824",
        role: "worker",
      },
      {
        name: "דור מהרשימה",
        local: "050-000-7825",
        e164: "+972500007825",
        role: "worker",
      },
      {
        name: "הילה מהרשימה",
        local: "050-000-7826",
        e164: "+972500007826",
        role: "worker",
      },
    ],
  },
} as const;

export type ConsoleImportBusiness =
  (typeof CONSOLE_IMPORT)[keyof typeof CONSOLE_IMPORT];

/**
 * The business opened afresh by the wizard's function, an earlier run's gone
 * first with its records: the accountant's invite saved with no link, and
 * the owner's login made when missing and on its team.
 */
export async function openConsoleImportBusiness(
  business: ConsoleImportBusiness,
): Promise<void> {
  await closeConsoleImportBusiness(business);
  await ensureLogins([business.owner]);
  await sql`select public.create_business(${SEEDED_PLATFORM_ADMIN}::uuid,
    ${business.name}, ${business.slug}, null, '#7c3aed', 'retail',
    ${sql.json([
      {
        name: business.accountant.name,
        phone: business.accountant.e164,
        role: "accountant",
      },
    ])}::jsonb)`;
  await sql`insert into public.memberships (business_id, user_id, role)
    select b.id, ${business.owner.id}, 'owner'
    from public.businesses b where b.slug = ${business.slug}`;
}

/**
 * The business gone with its records, when the test is done, and no longer
 * a demo: `private.demo_businesses` has no foreign key.
 */
export async function closeConsoleImportBusiness(
  business: ConsoleImportBusiness,
): Promise<void> {
  const id = await businessIdBySlug(business.slug);
  if (!id) return;
  await sql`delete from private.demo_businesses where business_id = ${id}`;
  await deleteRealBusiness(id);
}

/**
 * The business closed to invites, as a hosted demo is
 * (`private.closed_to_invites`): a demo with no definition, which takes
 * none. It keeps its people (`reopenConsoleImportToInvites` undoes it).
 */
export async function closeConsoleImportToInvites(
  business: ConsoleImportBusiness,
): Promise<void> {
  await sql`insert into private.demo_businesses (business_id, definition)
    select b.id, '{}' from public.businesses b where b.slug = ${business.slug}`;
}

/** The business takes invites again: no longer a demo. */
export async function reopenConsoleImportToInvites(
  business: ConsoleImportBusiness,
): Promise<void> {
  await sql`delete from private.demo_businesses d
    using public.businesses b
    where d.business_id = b.id and b.slug = ${business.slug}`;
}

export type ImportedInvite = {
  phone: string;
  name: string | null;
  role: string;
  /** No link was ever made for it. */
  pending: boolean;
  /** Not claimed, nor cancelled. */
  open: boolean;
  cancelled: boolean;
  /** The import that made it, or null. */
  importId: string | null;
  /** Someone on the ConceptApp team saved it. */
  byTeam: boolean;
};

/** Every invite the business has, cancelled ones too, oldest first. */
export async function invitesIn(business: {
  slug: string;
}): Promise<ImportedInvite[]> {
  return await sql<ImportedInvite[]>`
    select i.phone, i.full_name as name, i.role::text as role,
      i.link_pending as pending, i.claimed_at is null as open,
      i.cancelled_at is not null as cancelled,
      i.import_id::text as "importId",
      exists (select 1 from public.platform_staff s
        where s.user_id = i.invited_by) as "byTeam"
    from public.invites i join public.businesses b on b.id = i.business_id
    where b.slug = ${business.slug}
    order by i.created_at, i.phone`;
}

/** The business's log rows of imports and their undos, oldest first. */
export async function importLog(business: {
  slug: string;
}): Promise<{ action: string; details: Record<string, unknown> }[]> {
  return await sql<{ action: string; details: Record<string, unknown> }[]>`
    select a.action, a.details from public.audit_log a
    join public.businesses b on b.id = a.business_id
    where b.slug = ${business.slug}
      and a.action in ('invite.import', 'invite.import_undo')
    order by a.created_at, a.id`;
}

/** The person's role in the business, or null when not an active member. */
export async function consoleImportRole(
  business: ConsoleImportBusiness,
  phone: string,
): Promise<string | null> {
  const [row] = await sql<{ role: string }[]>`
    select m.role::text as role from public.memberships m
    join public.businesses b on b.id = m.business_id
    join public.profiles p on p.id = m.user_id
    where b.slug = ${business.slug} and p.phone = ${phone} and m.active`;
  return row?.role ?? null;
}

/**
 * The Team screen's people import (inviting from a list, part 5): one real
 * business per screen size, opened by the wizard's own function, so it takes
 * invites as a demo never does here. On its team: its owner, a manager and
 * a worker raised to edit the team (`perms`), each with a login of their
 * own. The wizard saved a manager's invite with no link, and an invite whose
 * link ran out waits too. Everyone else is on the lists the spec pastes.
 * Fictional numbers of their own block (050-000-79xx), in no other spec;
 * nobody here is ever sent anything.
 */
function teamImportBusiness(size: string, label: string, first: number) {
  const number = (at: number) => {
    const digits = String(first + at);
    return { local: `050-000-${digits}`, e164: `+97250000${digits}` };
  };
  const login = (at: number, name: string) => ({
    id: `00000000-0000-4000-a000-00000000${first + at}`,
    name,
    ...number(at),
  });
  const person = (at: number, name: string) => ({ name, ...number(at) });
  return {
    slug: `team-import-e2e-${size}`,
    name: `צוות מרשימה ${label}`,
    owner: login(0, "שירה בעלים"),
    manager: login(1, "מאיר מנהל"),
    editor: login(2, "עדי עורכת"),
    /** The wizard's manager, with no link yet: her line on the list names no role. */
    wizard: person(3, "דליה מהאשף"),
    /** An invite whose link ran out: "קישור חדש" on the done screen. */
    lapsed: person(4, "גלעד שפג"),
    /** The owner's list: new people, the second one a manager by its line. */
    people: [
      { ...person(5, "אביגיל מהרשימה"), role: "worker" },
      { ...person(6, "בנימין מהרשימה"), role: "manager" },
      { ...person(7, "חן מהרשימה"), role: "worker" },
    ] as const,
    /** The owner's second list, taken back. */
    takenBack: person(8, "עומר לביטול"),
    /** The manager's list: one new person, and a line naming the owner's role. */
    fromManager: person(9, "יעל מהמנהל"),
    ownerLine: person(10, "נועה חדשה"),
    /** The worker who edits the team: a line naming a manager. */
    managerLine: person(11, "תמר חדשה"),
  };
}

export const TEAM_IMPORT = {
  phone: teamImportBusiness("phone", "טלפון", 7900),
  tablet: teamImportBusiness("tablet", "טאבלט", 7920),
  desktop: teamImportBusiness("desktop", "מחשב", 7940),
};

export type TeamImportBusiness = ReturnType<typeof teamImportBusiness>;

/**
 * The business opened afresh by the wizard's function, an earlier run's gone
 * first with its records: the wizard's manager saved with no link, its three
 * people on its team (their logins made when missing), and an invite to a
 * worker whose link ran out yesterday.
 */
export async function openTeamImportBusiness(
  business: TeamImportBusiness,
): Promise<void> {
  await closeTeamImportBusiness(business);
  await ensureLogins([business.owner, business.manager, business.editor]);
  await sql`select public.create_business(${SEEDED_PLATFORM_ADMIN}::uuid,
    ${business.name}, ${business.slug}, null, '#0e7490', 'general',
    ${sql.json([
      {
        name: business.wizard.name,
        phone: business.wizard.e164,
        role: "manager",
      },
    ])}::jsonb)`;
  await sql`insert into public.memberships (business_id, user_id, role)
    select b.id, ${business.owner.id}, 'owner'
    from public.businesses b where b.slug = ${business.slug}`;
  await sql`insert into public.memberships (business_id, user_id, role)
    select b.id, ${business.manager.id}, 'manager'
    from public.businesses b where b.slug = ${business.slug}`;
  await sql`insert into public.memberships (business_id, user_id, role, perms)
    select b.id, ${business.editor.id}, 'worker', '{team.view,team.edit}'
    from public.businesses b where b.slug = ${business.slug}`;
  await sql`insert into public.invites
      (business_id, phone, role, full_name, token_hash, invited_by, expires_at)
    select b.id, ${business.lapsed.e164}, 'worker', ${business.lapsed.name},
      md5(random()::text) || md5(random()::text), ${business.owner.id},
      now() - interval '1 day'
    from public.businesses b where b.slug = ${business.slug}`;
}

/**
 * The business gone with its records, when the test is done, and no longer
 * a demo: `private.demo_businesses` has no foreign key.
 */
export async function closeTeamImportBusiness(
  business: TeamImportBusiness,
): Promise<void> {
  const id = await businessIdBySlug(business.slug);
  if (!id) return;
  await sql`delete from private.demo_businesses where business_id = ${id}`;
  await deleteRealBusiness(id);
}

/**
 * The business closed to invites, as a hosted demo is
 * (`private.closed_to_invites`), or open again: a demo with no definition
 * takes none. It keeps its people.
 */
export async function setTeamImportInvites(
  business: TeamImportBusiness,
  open: boolean,
): Promise<void> {
  await sql`delete from private.demo_businesses d
    using public.businesses b
    where d.business_id = b.id and b.slug = ${business.slug}`;
  if (open) return;
  await sql`insert into private.demo_businesses (business_id, definition)
    select b.id, '{}' from public.businesses b where b.slug = ${business.slug}`;
}

/**
 * The invite to this number, unclaimed or not, as the import left it: who
 * saved it, whether its link was ever made and whether it still runs.
 */
export async function teamImportInvite(
  business: TeamImportBusiness,
  phone: string,
): Promise<{
  name: string | null;
  role: string;
  invitedBy: string | null;
  pending: boolean;
  open: boolean;
  runs: boolean;
} | null> {
  const [row] = await sql<
    {
      name: string | null;
      role: string;
      invitedBy: string | null;
      pending: boolean;
      open: boolean;
      runs: boolean;
    }[]
  >`
    select i.full_name as name, i.role::text as role,
      i.invited_by::text as "invitedBy", i.link_pending as pending,
      i.claimed_at is null as open, i.expires_at > now() as runs
    from public.invites i join public.businesses b on b.id = i.business_id
    where b.slug = ${business.slug} and i.phone = ${phone}
    order by i.created_at desc
    limit 1`;
  return row ?? null;
}

/**
 * A worker's first day (closing the pilot, PR 27; e2e/first-day.spec.ts),
 * one business for each of its two projects: a real business opened by the
 * console's wizard from the general template, as a pilot business of any
 * kind is, with a new worker in the wizard's staff; its owner already on
 * the team, who makes the worker's link on /team. Real, since a demo
 * business takes no invites outside the local seed and real people never
 * join one. The worker's number has never signed in on a fresh database
 * (CI's), so their first sign-in is the code at /join. The numbers and the
 * owner's id are in no other spec.
 */
export const FIRST_DAY = {
  "webkit-390": {
    slug: "first-day-e2e-webkit",
    name: "עסק ליום הראשון באייפון",
    owner: {
      id: "00000000-0000-4000-a000-000000000e41",
      name: "אורית בעלים",
      e164: "+972500004840",
    },
    worker: { name: "מאיה חדשה", e164: "+972500004841" },
  },
  "chromium-320": {
    slug: "first-day-e2e-narrow",
    name: "עסק ליום הראשון במסך צר",
    owner: {
      id: "00000000-0000-4000-a000-000000000e42",
      name: "אורית בעלים",
      e164: "+972500004850",
    },
    worker: { name: "עידו חדש", e164: "+972500004851" },
  },
} as const;

export type FirstDayBusiness = (typeof FIRST_DAY)[keyof typeof FIRST_DAY];

/**
 * The business opened afresh, an earlier run's gone first with its records:
 * the wizard's own function with the worker in its staff (saved with no
 * link), the owner's membership, and the worker's first link made by the
 * owner as /team's "יצירת קישור" makes it (`issueFirstInviteLink`, through
 * `public.team_invite_first_link`, which refuses once the invite has a link).
 * Returns the token, as /join/<token> takes it.
 */
export async function openFirstDayBusiness(
  business: FirstDayBusiness,
): Promise<string> {
  await closeFirstDayBusiness(business);
  await ensureLogins([business.owner]);
  const [opened] = await sql<{ id: string }[]>`
    select public.create_business(${SEEDED_PLATFORM_ADMIN}::uuid,
      ${business.name}, ${business.slug}, null, '#0f766e', 'general',
      ${sql.json([
        {
          name: business.worker.name,
          phone: business.worker.e164,
          role: "worker",
        },
      ])}::jsonb)::text as id`;
  if (!opened) throw new Error(`Could not open ${business.slug}`);
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${opened.id}, ${business.owner.id}, 'owner')`;
  const token = randomBytes(32).toString("base64url");
  await sql`select public.team_invite_first_link(${business.owner.id}::uuid,
    (select i.id from public.invites i
      where i.business_id = ${opened.id} and i.phone = ${business.worker.e164}
        and i.claimed_at is null),
    ${createHash("sha256").update(token, "utf8").digest("hex")})`;
  return token;
}

/**
 * Next week published by the owner, as the builder publishes it, with the
 * worker who just joined on its first day's morning, 09:00 to 16:00: always
 * ahead, whatever the hour. Returns that day, and its weekday (0 Sunday).
 */
export async function publishFirstDayWeek(
  business: FirstDayBusiness,
): Promise<{ day: string; weekday: number }> {
  const worker = await userIdOf(business.worker.e164);
  const [week] = await sql<{ id: string; day: string; weekday: number }[]>`
    with here as (
      select b.id, (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as starts_on
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.slug = ${business.slug}
    ),
    next_week as (
      select id, today - ((extract(dow from today)::int - starts_on + 7) % 7)
        + 7 as starts_on
      from here
    )
    select public.open_schedule_week(id, starts_on,
        now() + interval '1 day')::text as id,
      starts_on::text as day,
      extract(dow from starts_on)::int as weekday
    from next_week`;
  if (!week) throw new Error(`Could not open next week at ${business.slug}`);
  await sql`select public.publish_week_schedule(${business.owner.id}, ${week.id},
    ${sql.json([
      {
        day: week.day,
        name: "בוקר",
        start: "09:00",
        end: "16:00",
        needed: 1,
        assignees: [{ user: worker, position: null }],
      },
    ])})`;
  return { day: week.day, weekday: week.weekday };
}

/** The worker's role in the business, or null when not an active member. */
export async function firstDayRole(
  business: FirstDayBusiness,
): Promise<string | null> {
  const [row] = await sql<{ role: string }[]>`
    select m.role::text as role from public.memberships m
    join public.businesses b on b.id = m.business_id
    join public.profiles p on p.id = m.user_id
    where b.slug = ${business.slug} and p.phone = ${business.worker.e164}
      and m.active`;
  return row?.role ?? null;
}

/** The worker's shifts on the business's clock, still open and ended. */
export async function firstDayEntries(
  business: FirstDayBusiness,
): Promise<{ open: number; ended: number }> {
  const [row] = await sql<{ open: number; ended: number }[]>`
    select count(*) filter (where e.clock_out is null)::int as open,
      count(*) filter (where e.clock_out is not null)::int as ended
    from public.time_entries e
    join public.businesses b on b.id = e.business_id
    join public.profiles p on p.id = e.user_id
    where b.slug = ${business.slug} and p.phone = ${business.worker.e164}`;
  return row ?? { open: 0, ended: 0 };
}

/** The business gone with its records, when the test is done. */
export async function closeFirstDayBusiness(
  business: FirstDayBusiness,
): Promise<void> {
  const id = await businessIdBySlug(business.slug);
  if (id) await deleteRealBusiness(id);
}

/**
 * Whom a worker asks to correct their hours (closing the pilot, PR 8): a
 * real business, as the pilot's is, from the shop's template (the clock and
 * chat on, no code asked), with its owner, a manager in its checkout and a
 * worker in its storeroom whose shift has been open since yesterday, over
 * the 24 hours the clock takes. With `near`, a second manager, in the
 * worker's storeroom. With `chat: false`, chat off. The departments are the
 * template's own, which already has a storeroom and a checkout. The people's
 * ids and numbers are in no other spec and in no pgTAP file. Made afresh for
 * each test and gone after with its records.
 */
export const ASK_FIX_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000f3",
  slug: "ask-fix-e2e",
  name: "עסק לתיקון שעות",
} as const;
export const ASK_FIX_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000916",
    name: "יעל תיקונים",
    local: "050-000-0916",
    e164: "+972500000916",
  },
  /** In the checkout. */
  manager: {
    id: "00000000-0000-4000-a000-000000000917",
    name: "אסף תיקונים",
    local: "050-000-0917",
    e164: "+972500000917",
  },
  /** In the storeroom, with the worker; only with `near`. */
  near: {
    id: "00000000-0000-4000-a000-000000000918",
    name: "מאיה תיקונים",
    local: "050-000-0918",
    e164: "+972500000918",
  },
  /** In the storeroom; forgot to clock out yesterday. */
  worker: {
    id: "00000000-0000-4000-a000-000000000919",
    name: "רז תיקונים",
    local: "050-000-0919",
    e164: "+972500000919",
  },
} as const;
/** How long ago the worker clocked in: past the 24 hours an entry may be. */
export const ASK_FIX_OPEN_HOURS = 26;
/**
 * The template's departments the people are in, by name: the shop's
 * `stock` and `checkout` (`retail` in 20261109000600_lists.sql), which
 * apply_template gives the business.
 */
export const ASK_FIX_DEPARTMENTS = {
  storeroom: "מחסן",
  checkout: "קופה",
} as const;

export async function openAskFixBusiness({
  near = false,
  chat = true,
}: {
  near?: boolean;
  chat?: boolean;
} = {}): Promise<void> {
  const { id, slug, name } = ASK_FIX_BUSINESS;
  const people = ASK_FIX_PEOPLE;
  await closeAskFixBusiness();
  await ensureLogins(Object.values(people));
  await sql`insert into public.businesses (id, slug, name)
    values (${id}, ${slug}, ${name})`;
  await sql`select public.apply_template(${id}, 'retail')`;
  const staff = [
    { person: people.owner, role: "owner" },
    { person: people.manager, role: "manager" },
    { person: people.worker, role: "worker" },
    ...(near ? [{ person: people.near, role: "manager" }] : []),
  ];
  for (const { person, role } of staff) {
    await sql`insert into public.memberships (business_id, user_id, role)
      values (${id}, ${person.id}, ${role})`;
  }
  // Into the template's own departments, by key: a department of the same
  // name added beside them would be refused (departments_name_idx).
  const members = [
    { person: people.worker, key: "stock" },
    { person: people.manager, key: "checkout" },
    ...(near ? [{ person: people.near, key: "stock" }] : []),
  ];
  for (const { person, key } of members) {
    const added = await sql`insert into public.department_members
        (department_id, business_id, user_id)
      select d.id, d.business_id, ${person.id}
      from public.departments d
      where d.business_id = ${id} and d.key = ${key}
        and d.archived_at is null
      returning user_id`;
    if (added.length !== 1) {
      throw new Error(`the shop's template has no department "${key}"`);
    }
  }
  await sql`update public.business_modules
    set settings = settings || ${sql.json({ requirePunchCode: false })}::jsonb
    where business_id = ${id} and module_key = 'time_clock'`;
  if (!chat) {
    await sql`update public.business_modules set enabled = false
      where business_id = ${id} and module_key = 'chat'`;
  }
  // Clocked in yesterday and never out: past the 24 hours, so it needs fixing.
  await sql`insert into public.time_entries (business_id, user_id, clock_in)
    values (${id}, ${people.worker.id},
      now() - make_interval(hours => ${ASK_FIX_OPEN_HOURS}))`;
}

/** The business gone with its records, when the test is done. */
export async function closeAskFixBusiness(): Promise<void> {
  await deleteRealBusiness(ASK_FIX_BUSINESS.id);
}

/**
 * "עזרה" on /me (closing the pilot, PR 15): a real business, as the pilot's
 * is, from the shop's template (the clock and chat on), with its owner, a
 * manager and a worker, nobody in a department. With `clock: false`, the
 * clock off, so nobody may edit it (`public.clock_editors` names nobody) and
 * a worker asks the owner. The people's ids and numbers are in no other spec
 * and in no pgTAP file. Made afresh for each test and gone after with its
 * records.
 */
export const HELP_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000f4",
  slug: "help-e2e",
  name: "עסק לעזרה",
} as const;
export const HELP_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000001001",
    name: "נגה עזרה",
    local: "050-000-1001",
    e164: "+972500001001",
  },
  manager: {
    id: "00000000-0000-4000-a000-000000001002",
    name: "עידו עזרה",
    local: "050-000-1002",
    e164: "+972500001002",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000001003",
    name: "שקד עזרה",
    local: "050-000-1003",
    e164: "+972500001003",
  },
} as const;

export async function openHelpBusiness({
  clock = true,
}: {
  clock?: boolean;
} = {}): Promise<void> {
  const { id, slug, name } = HELP_BUSINESS;
  const people = HELP_PEOPLE;
  await closeHelpBusiness();
  await ensureLogins(Object.values(people));
  await sql`insert into public.businesses (id, slug, name)
    values (${id}, ${slug}, ${name})`;
  await sql`select public.apply_template(${id}, 'retail')`;
  for (const { person, role } of [
    { person: people.owner, role: "owner" },
    { person: people.manager, role: "manager" },
    { person: people.worker, role: "worker" },
  ]) {
    await sql`insert into public.memberships (business_id, user_id, role)
      values (${id}, ${person.id}, ${role})`;
  }
  if (!clock) {
    const off = await sql`update public.business_modules set enabled = false
      where business_id = ${id} and module_key = 'time_clock'
      returning module_key`;
    if (off.length !== 1) throw new Error("the shop's template has no clock");
  }
}

/** The business gone with its records, when the test is done. */
export async function closeHelpBusiness(): Promise<void> {
  await deleteRealBusiness(HELP_BUSINESS.id);
}

/** One error of the error log (closing the pilot, PR 13), as it is kept. */
export type LoggedError = {
  message: string;
  digest: string | null;
  release: string | null;
  count: number;
};

/**
 * The error log's rows of one kind on one route (`private.app_errors`, PR
 * 12), every hour's: what a test made the app write, beside what earlier
 * runs left.
 */
export async function loggedErrors(
  kind: string,
  routePath: string,
): Promise<LoggedError[]> {
  return sql<LoggedError[]>`
    select e.message, e.digest, e.release, e.count
    from private.app_errors e
    where e.kind = ${kind} and e.route_path = ${routePath}
    order by e.in_hour`;
}

/**
 * An error the server's log keeps (closing the pilot, PR 14's card): written
 * now through `public.note_app_error`, as the database's owner, at a route
 * of its own, `times` times; the console's card counts it in its day.
 */
export async function noteConsoleError(
  routePath: string,
  times = 1,
): Promise<void> {
  for (let n = 0; n < times; n++) {
    await sql`select public.note_app_error('render', ${routePath}, 'e2e', null, null, now())`;
  }
}

/** The log's rows of a route the test wrote, gone. */
export async function forgetConsoleErrors(routePath: string): Promise<void> {
  await sql`delete from private.app_errors where route_path = ${routePath}`;
}

/**
 * Analytics on the real screen (A1d): a real business of its own, from the
 * shop's template (lists, the time clock and analytics on), with an owner, a
 * manager and a worker whose ids and numbers are in no other spec or pgTAP
 * file, and one past week of lists and hours with numbers the spec knows.
 * Made afresh for each test, through the database functions the app uses
 * where there is one, and gone after with its records.
 */
export const INSIGHTS_BUSINESS = {
  id: "00000000-0000-4000-b000-0000000000f0",
  slug: "insights-e2e",
  name: "עסק לנתונים",
} as const;
export const INSIGHTS_PEOPLE = {
  owner: {
    id: "00000000-0000-4000-a000-000000000927",
    name: "אילנה נתונים",
    local: "050-000-0927",
    e164: "+972500000927",
  },
  manager: {
    id: "00000000-0000-4000-a000-000000000928",
    name: "משה נתונים",
    local: "050-000-0928",
    e164: "+972500000928",
  },
  worker: {
    id: "00000000-0000-4000-a000-000000000929",
    name: "תמר נתונים",
    local: "050-000-0929",
    e164: "+972500000929",
  },
} as const;

/**
 * The past week the business's lists and hours are in: Sunday 1 November
 * 2026 to Saturday 7 November, in Israel's winter time (UTC+2), and the
 * month it is in, as the clock's team screen asks for it.
 */
export const INSIGHTS_WEEK = {
  start: "2026-11-01",
  end: "2026-11-07",
  month: "2026-11",
} as const;

/**
 * What the week holds, which the spec reads back on the screen:
 * - "הזמנה לבר" (lemons, ice) on Sunday with 12 lemons and 3 ice, finished
 *   on time; again on Tuesday with 8 lemons and no ice, missed.
 * - "הזמנה למטבח" (onions, olive oil) on Sunday with 6 onions and no oil,
 *   finished late.
 * - "ניקיון ערב", typed when sending, asking no quantity, on Wednesday,
 *   finished on time.
 * - The worker on Sunday 09:00–17:00 with an unpaid half hour (7:30) and on
 *   Monday 09:00–13:00 (4:00); the manager on Sunday 08:00–12:15 (4:15).
 */
export const INSIGHTS_LISTS = {
  // Ice is counted in bags (A3b), so its line on the screen adds the amount.
  bar: { name: "הזמנה לבר", lemons: "לימונים", ice: "קרח", iceUnit: "שקיות" },
  kitchen: { name: "הזמנה למטבח", onions: "בצל", oil: "שמן זית" },
  cleaning: { name: "ניקיון ערב", floor: "שטיפת רצפה" },
} as const;

export async function openInsightsBusiness(): Promise<void> {
  const business = INSIGHTS_BUSINESS;
  const { owner, manager, worker } = INSIGHTS_PEOPLE;
  const people = [owner, manager, worker];
  const { bar, kitchen, cleaning } = INSIGHTS_LISTS;
  await closeInsightsBusiness();
  await ensureLogins(people);
  await sql`delete from public.push_subscriptions
    where user_id in ${sql(people.map((p) => p.id))}`;
  await sql`insert into public.businesses (id, slug, name)
    values (${business.id}, ${business.slug}, ${business.name})`;
  await sql`select public.apply_template(${business.id}, 'retail')`;
  await sql`insert into public.memberships (business_id, user_id, role)
    values (${business.id}, ${owner.id}, 'owner'),
      (${business.id}, ${manager.id}, 'manager'),
      (${business.id}, ${worker.id}, 'worker')`;

  const workers = { kind: "role", role: "worker" };
  // An order that asks how many of each, as the owner saves it.
  const order = async (name: string, labels: readonly string[]) => {
    const template = {
      name,
      asksQuantities: true,
      recipient: workers,
      items: labels.map((label) => ({
        kind: "check",
        label,
        defaultQuantity: 1,
        ...(label === bar.ice ? { unit: bar.iceUnit } : {}),
      })),
    };
    const [row] = await sql<{ id: string | null }[]>`
      select (public.save_list_template(${owner.id}::uuid, ${business.id}::uuid,
        ${sql.json(template)}::jsonb) ->> 'id')::uuid as id`;
    if (!row?.id) throw new Error(`No template ${name}`);
    return row.id;
  };
  const barId = await order(bar.name, [bar.lemons, bar.ice]);
  const kitchenId = await order(kitchen.name, [kitchen.onions, kitchen.oil]);

  // A list sent now by the owner, then moved to its day in the week: the
  // times are Israel's (+02:00 in November).
  const at = (day: string, time: string) => `${day}T${time}:00+02:00`;
  const sent = async (list: Record<string, unknown>) => {
    const [row] = await sql<{ id: string | null }[]>`
      select public.send_list(${owner.id}::uuid, ${business.id}::uuid,
        ${sql.json({ ...list, recipient: workers })}::jsonb) as id`;
    if (!row?.id) throw new Error("No list was sent");
    return row.id;
  };
  const asking = async (
    templateId: string,
    amounts: Record<string, number>,
  ) => {
    const items = await sql<{ id: string; label: string }[]>`
      select id, label from public.list_template_items
      where template_id = ${templateId}`;
    const quantities = Object.fromEntries(
      items.map((i) => [i.id, amounts[i.label] ?? 0]),
    );
    return sent({ template: templateId, quantities });
  };
  const close = async (
    id: string,
    day: string,
    times: { opens: string; due: string; late?: string },
    end: { finished: string } | { missed: string },
  ) => {
    const finished = "finished" in end ? at(day, end.finished) : null;
    const missed = "missed" in end ? at(day, end.missed) : null;
    await sql`update public.lists set
        opens_at = ${at(day, times.opens)}::timestamptz,
        due_at = ${at(day, times.due)}::timestamptz,
        late_at = ${times.late ? at(day, times.late) : null}::timestamptz,
        status = ${finished ? "finished" : "missed"},
        finished_at = ${finished}::timestamptz,
        finished_by = ${finished ? worker.id : null}::uuid,
        closed_at = ${missed}::timestamptz
      where id = ${id} and business_id = ${business.id}`;
  };
  const [sunday, monday, tuesday, wednesday] = [0, 1, 2, 3].map(
    (n) => `2026-11-0${n + 1}`,
  ) as [string, string, string, string];
  await close(
    await asking(barId, { [bar.lemons]: 12, [bar.ice]: 3 }),
    sunday,
    { opens: "09:00", due: "11:00" },
    { finished: "10:00" },
  );
  await close(
    await asking(kitchenId, { [kitchen.onions]: 6, [kitchen.oil]: 0 }),
    sunday,
    { opens: "10:00", due: "12:00", late: "12:00" },
    { finished: "13:00" },
  );
  await close(
    await asking(barId, { [bar.lemons]: 8, [bar.ice]: 0 }),
    tuesday,
    { opens: "09:00", due: "11:00", late: "11:00" },
    { missed: "23:00" },
  );
  await close(
    await sent({
      name: cleaning.name,
      items: [{ kind: "check", label: cleaning.floor }],
    }),
    wednesday,
    { opens: "18:00", due: "20:00" },
    { finished: "19:00" },
  );

  // The hours, as the clock records them.
  const shift = async (
    person: string,
    day: string,
    from: string,
    to: string,
    unpaid?: { from: string; to: string },
  ) => {
    const [entry] = await sql<{ id: string }[]>`
      insert into public.time_entries (business_id, user_id, clock_in, clock_out)
      values (${business.id}, ${person}, ${at(day, from)}::timestamptz,
        ${at(day, to)}::timestamptz)
      returning id`;
    if (!entry) throw new Error(`No shift on ${day}`);
    if (unpaid) {
      await sql`insert into public.time_breaks
          (entry_id, business_id, user_id, started_at, ended_at, unpaid)
        values (${entry.id}, ${business.id}, ${person},
          ${at(day, unpaid.from)}::timestamptz, ${at(day, unpaid.to)}::timestamptz, true)`;
    }
  };
  await shift(worker.id, sunday, "09:00", "17:00", {
    from: "13:00",
    to: "13:30",
  });
  await shift(worker.id, monday, "09:00", "13:00");
  await shift(manager.id, sunday, "08:00", "12:15");

  // The week's schedule, published (A2): Sunday needs two and has both,
  // Monday two and has the worker alone, Tuesday one and nobody. The worker
  // asked to give Sunday's away; the manager took it and the owner declined.
  // No one away: the clock's team screen, read below, says who was.
  const [week] = await sql<{ id: string }[]>`
    insert into public.schedule_weeks
      (business_id, starts_on, availability_due_at, schedule_published_at)
    values (${business.id}, ${sunday}, ${at("2026-10-29", "16:00")}::timestamptz,
      ${at("2026-10-30", "10:00")}::timestamptz)
    returning id`;
  if (!week) throw new Error("No week");
  const planned = async (
    day: string,
    needed: number,
    people: readonly string[],
  ) => {
    const [row] = await sql<{ id: string }[]>`
      insert into public.schedule_shifts
        (business_id, week_id, day, name, starts_at, ends_at, needed)
      values (${business.id}, ${week.id}, ${day}, 'בוקר', '09:00', '17:00', ${needed})
      returning id`;
    if (!row) throw new Error(`No shift on ${day}`);
    for (const person of people) {
      await sql`insert into public.shift_assignments (shift_id, business_id, user_id)
        values (${row.id}, ${business.id}, ${person})`;
    }
    return row.id;
  };
  const sundayShift = await planned(sunday, 2, [worker.id, manager.id]);
  await planned(monday, 2, [worker.id]);
  await planned(tuesday, 1, []);
  await sql`insert into public.shift_swaps (business_id, shift_id, requested_by, status,
      taken_by, taken_at, decided_by, decided_at, shift, created_at)
    values (${business.id}, ${sundayShift}, ${worker.id}, 'declined', ${manager.id},
      ${at("2026-10-30", "12:00")}::timestamptz, ${owner.id},
      ${at("2026-10-30", "13:00")}::timestamptz, private.shift_brief(${sundayShift}::uuid),
      ${at("2026-10-30", "11:00")}::timestamptz)`;

  // Next week, published with one shift nobody has yet: on the current
  // week, "מה כדאי לבדוק" says so and leads to filling it (A3).
  const [ahead] = await sql<{ id: string; starts_on: string }[]>`
    with here as (
      select (now() at time zone b.timezone)::date as today,
        coalesce((m.settings ->> 'weekStartsOn')::int, 0) as week_starts
      from public.businesses b
      join public.business_modules m
        on m.business_id = b.id and m.module_key = 'scheduling'
      where b.id = ${business.id}
    )
    insert into public.schedule_weeks
      (business_id, starts_on, availability_due_at, schedule_published_at)
    select ${business.id},
      today - ((extract(dow from today)::int - week_starts + 7) % 7) + 7,
      now() - interval '1 day', now() - interval '1 hour'
    from here
    returning id, starts_on::text as starts_on`;
  if (!ahead) throw new Error("No next week");
  await sql`insert into public.schedule_shifts
      (business_id, week_id, day, name, starts_at, ends_at, needed)
    values (${business.id}, ${ahead.id}, ${ahead.starts_on}, 'בוקר', '09:00', '17:00', 1)`;
}

/** The first day of the insights business's next week, published by the spec. */
export async function insightsNextWeek(): Promise<string> {
  const [week] = await sql<{ starts_on: string }[]>`
    select starts_on::text as starts_on from public.schedule_weeks
    where business_id = ${INSIGHTS_BUSINESS.id} and starts_on > ${INSIGHTS_WEEK.end}`;
  if (!week) throw new Error("No next week");
  return week.starts_on;
}

/** Forget the business, when the test is done. */
export async function closeInsightsBusiness(): Promise<void> {
  await deleteRealBusiness(INSIGHTS_BUSINESS.id);
}

/**
 * The AI assistant (AI1b) in the analytics spec's business: switched on, as
 * the console does for a business that pays for it, with its monthly cap.
 * The business, its conversations, memories and usage go with
 * `closeInsightsBusiness`.
 */
export async function openAssistant(monthlyBudgetUsd = 10): Promise<void> {
  await sql`insert into public.business_modules (business_id, module_key, enabled, settings)
    values (${INSIGHTS_BUSINESS.id}, 'assistant', true,
      ${sql.json({ monthlyBudgetUsd })}::jsonb)
    on conflict (business_id, module_key)
    do update set enabled = true, settings = excluded.settings`;
}

/** Spends the business's month, as a month of questions would. */
export async function spendAssistantMonth(micros: number): Promise<void> {
  await sql`insert into public.assistant_usage (business_id, month, requests, cost_micros)
    values (${INSIGHTS_BUSINESS.id},
      date_trunc('month', now() at time zone 'UTC')::date, 1, ${micros})
    on conflict (business_id, month) do update set cost_micros = excluded.cost_micros`;
}

/** The business's assistant memories, as kept. */
export async function assistantMemories(): Promise<string[]> {
  const rows = await sql<{ fact: string }[]>`
    select fact from public.assistant_memories
    where business_id = ${INSIGHTS_BUSINESS.id} order by created_at`;
  return rows.map((row) => row.fact);
}

/** What the business's month cost, in millionths of a dollar, and how many calls. */
export async function assistantUsage(): Promise<{
  requests: number;
  cost: number;
}> {
  const [row] = await sql<{ requests: number; cost_micros: string }[]>`
    select requests, cost_micros from public.assistant_usage
    where business_id = ${INSIGHTS_BUSINESS.id}
      and month = date_trunc('month', now() at time zone 'UTC')::date`;
  return { requests: row?.requests ?? 0, cost: Number(row?.cost_micros ?? 0) };
}

/**
 * The register (R2) at the demo restaurant as the local seed has it: off,
 * with its settings as they start, and none of the sales, days or grants a
 * test left.
 */
export async function resetDemoRegister(): Promise<void> {
  await sql`delete from public.register_sales where business_id = ${DEMO_RESTAURANT}`;
  await sql`delete from public.register_days where business_id = ${DEMO_RESTAURANT}`;
  await sql`
    update public.memberships
    set perms = array_remove(perms, 'register.view')
    where business_id = ${DEMO_RESTAURANT}`;
  await sql`
    update public.business_modules set enabled = false, settings = '{}'
    where business_id = ${DEMO_RESTAURANT} and module_key = 'register'`;
}

/** Yesterday's one sale, paid 45 in cash, on a day nobody closed. */
export async function forgetDemoRegisterDay(phone: string): Promise<void> {
  const sale = randomUUID();
  const at = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const bill = {
    kind: "pickup",
    customer: "דנה",
    lines: [{ name: "מתנה", quantity: 1, unitAgorot: 4500 }],
  };
  await sql`
    select public.save_register_sale(
      u.id, ${DEMO_RESTAURANT}, ${sale}, 0, ${sql.json(bill)}, ${at})
    from auth.users u where u.phone = ${phone.replace("+", "")}`;
  await sql`
    select public.take_register_payment(
      u.id, ${sale}, ${randomUUID()}, 4500, 'cash', 4500, 5000, ${at})
    from auth.users u where u.phone = ${phone.replace("+", "")}`;
}

/** The demo register's days: what each opened with, and what was counted. */
export async function demoRegisterDays(): Promise<
  { opening: number; counted: number | null }[]
> {
  return sql<{ opening: number; counted: number | null }[]>`
    select opening_agorot as opening, counted_agorot as counted
    from public.register_days where business_id = ${DEMO_RESTAURANT}
    order by day`;
}

/** Gives one of the demo restaurant's people the register to sell at. */
export async function giveDemoRegister(phone: string): Promise<void> {
  await sql`
    update public.memberships m
    set perms = array_append(m.perms, 'register.view')
    from auth.users u
    where u.id = m.user_id and m.business_id = ${DEMO_RESTAURANT}
      and u.phone = ${phone.replace("+", "")}
      and not 'register.view' = any (m.perms)`;
}

/** The payments of the demo restaurant's sales, as written, oldest first. */
export async function demoRegisterPayments(): Promise<
  { method: string; kind: string; agorot: number }[]
> {
  return sql<{ method: string; kind: string; agorot: number }[]>`
    select p.method, p.kind, p.amount_agorot as agorot
    from public.register_payments p
    join public.register_sales s on s.id = p.sale_id
    where s.business_id = ${DEMO_RESTAURANT}
    order by p.at, p.amount_agorot desc`;
}
