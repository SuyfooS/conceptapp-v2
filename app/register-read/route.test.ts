import { registerReadHref } from "@domain/register-sync";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The register's reads with the session and the database stood in for: each
// question to its own function, 404 for whoever it isn't for, and nothing kept.

vi.mock("server-only", () => ({}));

const BUSINESS = "10000000-0000-4000-b000-000000000001";
const PERSON = "00000000-0000-4000-a000-000000000012";
const SALE = "30000000-0000-4000-a000-000000000001";

const mocks = vi.hoisted(() => ({
  sameOrigin: vi.fn(),
  getOwnPlace: vi.fn(),
  getRegisterDay: vi.fn(),
  getRegisterMenu: vi.fn(),
  getRegisterReport: vi.fn(),
  getRegisterSale: vi.fn(),
}));
vi.mock("@/app/origin", () => ({ sameOriginRequest: mocks.sameOrigin }));
vi.mock("@db/session", () => ({ getOwnPlace: mocks.getOwnPlace }));
vi.mock("@db/register", () => mocks);

const { GET } = await import("./route");
const get = (asked: Parameters<typeof registerReadHref>[2]) =>
  GET(
    new Request(
      `http://localhost:3000${registerReadHref(BUSINESS, PERSON, asked)}`,
    ),
  );

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.sameOrigin.mockResolvedValue(true);
  mocks.getOwnPlace.mockResolvedValue({ userId: PERSON });
});

describe("a read of the register", () => {
  it("refuses another site, a question that isn't one, and someone signed out", async () => {
    mocks.sameOrigin.mockResolvedValue(false);
    expect((await get({ ask: "day" })).status).toBe(403);
    mocks.sameOrigin.mockResolvedValue(true);
    const odd = new Request("http://localhost:3000/register-read?ask=all");
    expect((await GET(odd)).status).toBe(400);
    mocks.getOwnPlace.mockResolvedValue(null);
    expect((await get({ ask: "day" })).status).toBe(401);
    expect(mocks.getRegisterDay).not.toHaveBeenCalled();
  });

  it("answers 409 once someone else is signed in on the same browser", async () => {
    mocks.getOwnPlace.mockResolvedValue({
      userId: "00000000-0000-4000-a000-000000000013",
    });
    expect((await get({ ask: "day" })).status).toBe(409);
    expect(mocks.getRegisterDay).not.toHaveBeenCalled();
  });

  it("answers 404 for whoever it isn't for", async () => {
    mocks.getRegisterSale.mockResolvedValue(null);
    expect((await get({ ask: "sale", sale: SALE })).status).toBe(404);
  });

  it("says nothing new for the menu the screen has", async () => {
    mocks.getRegisterMenu.mockResolvedValueOnce("same");
    const same = await get({ ask: "menu", version: 3 });
    expect(same.status).toBe(200);
    expect(await same.json()).toBeNull();
    expect(same.headers.get("cache-control")).toBe("no-store");
    mocks.getRegisterMenu.mockResolvedValueOnce(null);
    expect((await get({ ask: "menu", version: 3 })).status).toBe(404);
  });

  it("reads a report of up to 93 days, first to last", async () => {
    mocks.getRegisterReport.mockResolvedValue([]);
    const ask = async (from: string, to: string) =>
      (await get({ ask: "report", from, to })).status;
    expect(await ask("2026-10-01", "2027-01-01")).toBe(200);
    expect(await ask("2026-10-01", "2027-01-02")).toBe(400);
    expect(await ask("2026-10-02", "2026-10-01")).toBe(400);
  });
});
