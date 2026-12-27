import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The register opens on in the hosted demo's restaurant, so it can be tried on
// a tablet (R2b, docs/agent/plans/register-plan.md). The local seed keeps it
// off: e2e/register.spec.ts switches it on and puts it back. Nothing it makes
// is a receipt, so no real business has it before R4.
const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

type Definition = { slug: string; register?: unknown };

const register = (path: string) =>
  [...read(path).matchAll(/\$json\$([\s\S]*?)\$json\$/g)].map(
    ([, json = "{}"]) => {
      const definition = JSON.parse(json) as Definition;
      return [definition.slug, definition.register];
    },
  );

describe("the register in the demo", () => {
  it("is on in the hosted demo's restaurant, and only it", () => {
    expect(register("supabase/hosted-demo.sql")).toEqual([
      ["demo-restaurant", true],
      ["demo-shop", undefined],
    ]);
  });

  it("is off in the local seed", () => {
    expect(register("supabase/seed.sql")).toEqual([
      ["demo-restaurant", undefined],
      ["demo-shop", undefined],
    ]);
  });

  it("starts the hosted restaurant again while its register is still off", () => {
    expect(read("supabase/hosted-demo.sql")).toMatch(
      /d\.definition -> 'register' = 'true'::jsonb\s+and not exists \([^)]*'register'::public\.module_key\s+and bm\.enabled\s*\)/,
    );
  });
});
