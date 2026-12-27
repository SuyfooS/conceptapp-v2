import { beforeEach, describe, expect, it, vi } from "vitest";

// The register's write with the session and the database stood in for: refused
// before anything is read from another site or for a body that isn't a write;
// the person the session's, the business the body's and one of theirs; a bill
// saved before its payment, in one trip; and nothing of it in the log.

vi.mock("server-only", () => ({}));

const BUSINESS = "10000000-0000-4000-b000-000000000001";
const COOKIE_BUSINESS = "10000000-0000-4000-b000-000000000002";
const NOT_THEIRS = "10000000-0000-4000-b000-000000000003";
const PERSON = "00000000-0000-4000-a000-000000000012";
const SOMEONE_ELSE = "00000000-0000-4000-a000-000000000013";
const KEY = "30000000-0000-4000-a000-000000000001";
const PAYMENT = "30000000-0000-4000-a000-000000000002";

const mocks = vi.hoisted(() => ({
  sameOrigin: vi.fn(),
  getOwnPlace: vi.fn(),
  saveSale: vi.fn(),
  takePayment: vi.fn(),
  cancelPayment: vi.fn(),
  cancelSale: vi.fn(),
  refundSaleOf: vi.fn(),
  closeRegisterDay: vi.fn(),
  reopenRegisterDay: vi.fn(),
  setRegisterOpening: vi.fn(),
}));
vi.mock("@/app/origin", () => ({ sameOriginRequest: mocks.sameOrigin }));
vi.mock("@db/session", () => ({ getOwnPlace: mocks.getOwnPlace }));
vi.mock("@db/register", () => {
  const { sameOrigin: _, getOwnPlace: __, ...writes } = mocks;
  return writes;
});

const { POST } = await import("./route");

const sale = {
  kind: "here",
  customer: "Dana",
  lines: [{ name: "Gift", quantity: 1, unitAgorot: 1000 }],
};
const payment = {
  key: PAYMENT,
  totalAgorot: 1000,
  leftAgorot: 1000,
  method: "card",
  amountAgorot: 1000,
  receivedAgorot: 1000,
};
const pay = {
  do: "pay",
  key: KEY,
  bill: { revision: 0, sale },
  payment,
};
const body = { business: BUSINESS, user: PERSON, write: pay };

const post = (content: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3000/register-write", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof content === "string" ? content : JSON.stringify(content),
    }),
  );

const nothingWritten = () => {
  expect(mocks.saveSale).not.toHaveBeenCalled();
  expect(mocks.takePayment).not.toHaveBeenCalled();
};

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.sameOrigin.mockResolvedValue(true);
  mocks.getOwnPlace.mockResolvedValue({
    userId: PERSON,
    viewing: false,
    place: { businessId: COOKIE_BUSINESS, role: "worker", enabled: [] },
    memberOf: [BUSINESS, COOKIE_BUSINESS],
  });
  mocks.saveSale.mockResolvedValue({ ok: true, value: { id: KEY } });
  mocks.takePayment.mockResolvedValue({ ok: true, value: { id: KEY } });
});

describe("a write from the register", () => {
  it("refuses another site, and a body that isn't a write, before anything is read", async () => {
    mocks.sameOrigin.mockResolvedValue(false);
    expect((await post(body)).status).toBe(403);
    mocks.sameOrigin.mockResolvedValue(true);
    expect((await post("{not json")).status).toBe(400);
    expect((await post({ ...body, extra: true })).status).toBe(400);
    expect((await post({ ...body, write: { do: "empty" } })).status).toBe(400);
    const long = { "content-length": String(300 * 1024) };
    expect((await post(body, long)).status).toBe(400);
    expect((await post("x".repeat(300 * 1024))).status).toBe(400);
    expect(mocks.getOwnPlace).not.toHaveBeenCalled();
    nothingWritten();
  });

  it("refuses someone signed out, someone else, a view session and a business not theirs", async () => {
    const own = await mocks.getOwnPlace();
    const refusals: [unknown, object, number, string][] = [
      [null, body, 401, "signedOut"],
      [own, { ...body, user: SOMEONE_ELSE }, 409, "person"],
      [{ ...own, viewing: true }, body, 403, "viewOnly"],
      [own, { ...body, business: NOT_THEIRS }, 403, "notMember"],
    ];
    for (const [who, sent, status, failure] of refusals) {
      mocks.getOwnPlace.mockResolvedValue(who);
      const answer = await post(sent);
      expect(answer.status).toBe(status);
      expect(await answer.json()).toMatchObject({ ok: false, failure });
    }
    nothingWritten();
  });

  it("says what the drawer opened with, and only a sum it can", async () => {
    mocks.setRegisterOpening.mockResolvedValue({ ok: true, value: null });
    const opening = (openingAgorot: number) => ({
      ...body,
      write: {
        do: "opening",
        day: "2026-12-27",
        openingAgorot,
        seenAgorot: null,
      },
    });
    const answer = await post(opening(25_050));
    expect(await answer.json()).toEqual({ ok: true, sale: null });
    expect(mocks.setRegisterOpening).toHaveBeenCalledWith(
      PERSON,
      BUSINESS,
      "2026-12-27",
      25_050,
      null,
    );
    expect((await post(opening(500_001))).status).toBe(400);
    expect(mocks.setRegisterOpening).toHaveBeenCalledTimes(1);
  });

  it("saves the bill and then takes its payment, as the session's person", async () => {
    const answer = await post(body);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toBe("no-store");
    expect(await answer.json()).toEqual({ ok: true, sale: { id: KEY } });
    expect(mocks.saveSale).toHaveBeenCalledWith(
      PERSON,
      BUSINESS,
      KEY,
      0,
      expect.objectContaining({ customer: "Dana" }),
    );
    expect(mocks.takePayment).toHaveBeenCalledWith(PERSON, KEY, payment);
  });

  it("takes no payment for a bill that wasn't saved, and gives back one saved whose payment was refused", async () => {
    mocks.saveSale.mockResolvedValueOnce({ ok: false, failure: "price" });
    const unsaved = await post(body);
    expect(unsaved.status).toBe(422);
    expect(mocks.takePayment).not.toHaveBeenCalled();
    mocks.takePayment.mockResolvedValue({ ok: false, failure: "dayClosed" });
    const unpaid = await post(body);
    expect(unpaid.status).toBe(409);
    expect(await unpaid.json()).toEqual({
      ok: false,
      failure: "dayClosed",
      sale: { id: KEY },
    });
  });

  it("logs an error's code and nothing of the bill", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.saveSale.mockRejectedValue(
      Object.assign(new Error("Dana's bill"), { code: "XX000" }),
    );
    const answer = await post(body);
    expect(answer.status).toBe(500);
    expect(JSON.stringify(log.mock.calls)).toContain("XX000");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Dana");
    log.mockRestore();
  });
});
