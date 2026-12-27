import { readModuleSettings } from "@domain/modules";
import { orderDay } from "@domain/orders";
import { vatPercentOn } from "@domain/register";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { manifest } from "./manifest";

/**
 * The register's settings as the database reads them
 * (supabase/migrations/20261227000200_register.sql): the manifest's defaults,
 * each stored value the manifest wouldn't take read as its default, and the
 * day and the VAT where @domain has them. Needs the local database
 * (`pnpm db:start`); run with `pnpm test:db`.
 */

const sql = postgres(
  process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  { max: 1, onnotice: () => {} },
);

afterAll(() => sql.end());

class Rollback extends Error {}

/** Runs `check` against a business of its own, in a transaction rolled back. */
async function withBusiness(
  slug: string,
  check: (tx: postgres.TransactionSql, id: string) => Promise<void>,
) {
  await sql
    .begin(async (tx) => {
      const [business] = await tx<{ id: string }[]>`
        insert into public.businesses (slug, name, timezone)
        values (${slug}, ${slug}, 'Asia/Jerusalem')
        returning id`;
      const id = business?.id ?? "";
      await tx`
        insert into public.business_modules (business_id, module_key, enabled, settings)
        values (${id}, 'register', false, '{}')`;
      await check(tx, id);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

async function store(tx: postgres.TransactionSql, id: string, json: string) {
  await tx`
    update public.business_modules bm
    set settings = ${json}::text::jsonb
    where bm.business_id = ${id} and bm.module_key = 'register'`;
}

describe("the register's settings", () => {
  it("default in the database as in the manifest", async () => {
    const [row] = await sql<{ settings: unknown }[]>`
      select private.register_settings(gen_random_uuid()) as settings`;
    expect(row?.settings).toEqual(manifest.settings.parse({}));
  });

  it("read each field as readModuleSettings reads it, anything not offered as the default", async () => {
    const cases: Record<string, string[]> = {
      customerName: ['"always"', '"ask"', '"never"', '"no"', "true", "null"],
      openingCash: ["0", "200", "5000", "5001", "-1", "12.5", '"200"', "null"],
      dayEndsAt: ['"04:30"', '"00:00"', '"24:00"', '"4:30"', "5", "null"],
      vatExempt: ["true", "false", '"true"', "1", "null"],
    };
    await withBusiness("register-settings-fields", async (tx, id) => {
      for (const [field, values] of Object.entries(cases)) {
        for (const value of [undefined, ...values]) {
          const json = value === undefined ? "{}" : `{"${field}": ${value}}`;
          await store(tx, id, json);
          const [row] = await tx<
            { needs: boolean; opening: number; vat: number; day: string }[]
          >`
            select private.register_needs_name(${id}) as needs,
              private.register_opening(${id}) as opening,
              private.register_vat(${id}, '2026-06-01') as vat,
              private.register_business_day(${id}, '2026-06-02T01:45:00Z')::text as day`;
          const read = readModuleSettings(manifest, JSON.parse(json));
          expect(row, json).toEqual({
            needs: read.customerName === "always",
            opening: read.openingCash * 100,
            vat: read.vatExempt ? 0 : vatPercentOn("2026-06-01"),
            // 04:45 in Israel.
            day: orderDay(
              new Date("2026-06-02T01:45:00Z"),
              "Asia/Jerusalem",
              read.dayEndsAt,
            ),
          });
        }
      }
    });
  });

  it("count the VAT of a day as vatPercentOn does", async () => {
    await withBusiness("register-settings-vat", async (tx, id) => {
      for (const day of ["2024-12-31", "2025-01-01", "2026-12-27"]) {
        const [row] = await tx<{ vat: number }[]>`
          select private.register_vat(${id}, ${day}::date) as vat`;
        expect(row?.vat, day).toBe(vatPercentOn(day));
      }
    });
  });

  it("turn the day where @domain/orders turns it, both changes of the clocks included", async () => {
    const instants = [
      "2026-11-21T02:59:00Z",
      "2026-11-21T03:00:00Z",
      "2026-03-27T01:59:00Z",
      "2026-03-27T02:00:00Z",
      "2026-10-24T23:30:00Z",
      "2026-10-25T02:59:00Z",
      "2026-10-25T03:00:00Z",
    ];
    await withBusiness("register-settings-day", async (tx, id) => {
      for (const instant of instants) {
        const [row] = await tx<{ day: string }[]>`
          select private.register_business_day(${id}, ${instant}::timestamptz)::text as day`;
        expect(row?.day, instant).toBe(
          orderDay(new Date(instant), "Asia/Jerusalem", "05:00"),
        );
      }
    });
  });
});
