import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The console's change of a sign-in number (closing the pilot, PR 23), with
// what it reads and writes stood in for: the team member signed in, the
// change in @db/phone-change, and the page's refresh. Only a platform admin
// reaches the database, only for the business and person the page bound,
// only with the number typed twice the same; the database's refusals keep
// their words, and nothing logged holds a number.

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getPlatformStaff: vi.fn(),
  changeSignInNumber: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@db/admin", () => ({ getPlatformStaff: mocks.getPlatformStaff }));
vi.mock("@db/phone-change", () => ({
  changeSignInNumber: mocks.changeSignInNumber,
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));

const { changeNumberAction } = await import("./actions");

const ADMIN = "00000000-0000-4000-a000-000000000005";
const BOUND = {
  businessId: "00000000-0000-4000-b000-0000000000f5",
  personId: "00000000-0000-4000-a000-000000006402",
};
const NEW = "+972500006403";
const OLD = "+972500006402";

/** The form as the page sends it: each field E.164, or empty. */
function form(phone: string, again: string = phone): FormData {
  const data = new FormData();
  data.set("phone", phone);
  data.set("again", again);
  return data;
}

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  mocks.getPlatformStaff
    .mockReset()
    .mockResolvedValue({ userId: ADMIN, role: "platform_admin" });
  mocks.changeSignInNumber
    .mockReset()
    .mockResolvedValue({ ok: true, previous: OLD });
  mocks.refresh.mockReset();
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("changeNumberAction", () => {
  it("changes the number as the platform admin, for the person the page bound, and the page reads them again", async () => {
    await expect(changeNumberAction(BOUND, {}, form(NEW))).resolves.toEqual({
      done: { phone: NEW, previous: OLD },
    });
    expect(mocks.changeSignInNumber).toHaveBeenCalledWith(
      ADMIN,
      BOUND.businessId,
      BOUND.personId,
      NEW,
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reads the number in any format, the same both times", async () => {
    await changeNumberAction(BOUND, {}, form("050-000-6403", "0500006403"));
    expect(mocks.changeSignInNumber).toHaveBeenCalledWith(
      ADMIN,
      BOUND.businessId,
      BOUND.personId,
      NEW,
    );
  });

  it("goes back to the number it replaced the same way", async () => {
    mocks.changeSignInNumber.mockResolvedValue({ ok: true, previous: NEW });
    await expect(changeNumberAction(BOUND, {}, form(OLD))).resolves.toEqual({
      done: { phone: OLD, previous: NEW },
    });
  });

  it("refuses anyone but a platform admin before anything is read", async () => {
    for (const staff of [null, { userId: ADMIN, role: "onboarder" }]) {
      mocks.getPlatformStaff.mockResolvedValue(staff);
      await expect(changeNumberAction(BOUND, {}, form(NEW))).resolves.toEqual({
        failure: "noPermission",
      });
    }
    expect(mocks.changeSignInNumber).not.toHaveBeenCalled();
  });

  it("sends nothing for a business or a person the page couldn't have bound", async () => {
    for (const bound of [
      null,
      "x",
      { ...BOUND, personId: "someone" },
      { ...BOUND, businessId: 7 },
      { ...BOUND, slug: "shop" },
    ]) {
      await expect(changeNumberAction(bound, {}, form(NEW))).resolves.toEqual({
        failure: "failed",
      });
    }
    expect(mocks.changeSignInNumber).not.toHaveBeenCalled();
  });

  it("says which field is wrong, and sends nothing", async () => {
    await expect(changeNumberAction(BOUND, {}, form(""))).resolves.toEqual({
      errors: { phone: "invalid" },
    });
    await expect(
      changeNumberAction(BOUND, {}, form(NEW, "+972500006404")),
    ).resolves.toEqual({ errors: { again: "mismatch" } });
    await expect(changeNumberAction(BOUND, {}, form(NEW, ""))).resolves.toEqual(
      { errors: { again: "mismatch" } },
    );
    expect(mocks.changeSignInNumber).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("keeps the database's refusal in its words, and reads nothing again", async () => {
    for (const failure of [
      "taken",
      "same",
      "team",
      "demo",
      "notOnStaff",
      "invalid",
      "noPermission",
    ] as const) {
      mocks.changeSignInNumber.mockResolvedValue({
        ok: false,
        failure,
        code: "x",
      });
      await expect(changeNumberAction(BOUND, {}, form(NEW))).resolves.toEqual({
        failure,
      });
    }
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });

  it("logs a failure by its code alone, never a number", async () => {
    mocks.changeSignInNumber.mockResolvedValue({
      ok: false,
      failure: "failed",
      code: "PGRST202",
    });
    await expect(changeNumberAction(BOUND, {}, form(NEW))).resolves.toEqual({
      failure: "failed",
    });
    mocks.changeSignInNumber.mockRejectedValue(
      Object.assign(new Error(`could not write ${NEW}`), { code: "08006" }),
    );
    await expect(changeNumberAction(BOUND, {}, form(NEW))).resolves.toEqual({
      failure: "failed",
    });
    expect(logged.mock.calls).toEqual([
      ["change_sign_in_number failed", "PGRST202"],
      ["change_sign_in_number failed", "08006"],
    ]);
    const said = JSON.stringify(logged.mock.calls);
    expect(said).not.toContain("6403");
    expect(said).not.toContain("6402");
  });
});
