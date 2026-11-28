import { describe, expect, it } from "vitest";
import {
  E164,
  numberToPutBack,
  PHONE_CHANGE_FAILURES,
  parsePhoneChange,
  phoneChangeFailureOf,
  previousNumber,
} from "./phone-change";

// Closing the pilot, PR 23: the console's form for a new sign-in number, and
// the database's refusals in the screen's words.

describe("parsePhoneChange", () => {
  it("takes the number typed twice, in E.164, however each was written", () => {
    expect(
      parsePhoneChange({ phone: "+972500006403", again: "+972500006403" }),
    ).toEqual({ ok: true, phone: "+972500006403" });
    expect(
      parsePhoneChange({ phone: "050-000-6403", again: " 0500006403 " }),
    ).toEqual({ ok: true, phone: "+972500006403" });
    expect(
      parsePhoneChange({ phone: "+972 50 000 6403", again: "972500006403" }),
    ).toEqual({ ok: true, phone: "+972500006403" });
  });

  it("refuses a first number that is empty, short or not a mobile", () => {
    for (const phone of [
      "",
      "   ",
      "050-000-64",
      "03-123-4567",
      "+447700900123",
    ]) {
      expect(parsePhoneChange({ phone, again: phone })).toEqual({
        ok: false,
        errors: { phone: "invalid" },
      });
    }
  });

  it("refuses a second number that differs, or is missing", () => {
    for (const again of ["+972500006404", "", "050-000-640", undefined]) {
      expect(parsePhoneChange({ phone: "+972500006403", again })).toEqual({
        ok: false,
        errors: { again: "mismatch" },
      });
    }
  });

  it("says only the first field's problem while it has one", () => {
    expect(parsePhoneChange({ phone: "05", again: "+972500006403" })).toEqual({
      ok: false,
      errors: { phone: "invalid" },
    });
  });

  it("reads anything but text as nothing typed", () => {
    expect(parsePhoneChange({ phone: 972500006403, again: null })).toEqual({
      ok: false,
      errors: { phone: "invalid" },
    });
    expect(parsePhoneChange({})).toEqual({
      ok: false,
      errors: { phone: "invalid" },
    });
    expect(
      parsePhoneChange({ phone: "+972500006403", again: ["+972500006403"] }),
    ).toEqual({ ok: false, errors: { again: "mismatch" } });
  });
});

describe("phoneChangeFailureOf", () => {
  it("names each refusal of the database", () => {
    expect(phoneChangeFailureOf({ code: "42501" })).toBe("noPermission");
    expect(phoneChangeFailureOf({ code: "42501", hint: "team" })).toBe("team");
    expect(phoneChangeFailureOf({ code: "42501", hint: "demo" })).toBe("demo");
    expect(phoneChangeFailureOf({ code: "22023", hint: "same" })).toBe("same");
    expect(phoneChangeFailureOf({ code: "22023" })).toBe("invalid");
    expect(phoneChangeFailureOf({ code: "23505" })).toBe("taken");
    expect(phoneChangeFailureOf({ code: "23514" })).toBe("invalid");
    expect(phoneChangeFailureOf({ code: "P0002" })).toBe("notOnStaff");
  });

  it("asks to try again for anything else, the function missing too", () => {
    expect(phoneChangeFailureOf({ code: "PGRST202" })).toBe("failed");
    expect(phoneChangeFailureOf({ code: "08006" })).toBe("failed");
    expect(phoneChangeFailureOf({ code: null, hint: null })).toBe("failed");
    expect(phoneChangeFailureOf({})).toBe("failed");
  });

  it("answers only failures the screen has words for", () => {
    const codes = ["42501", "22023", "23505", "23514", "P0002", "x"];
    const hints = [null, "team", "demo", "same", "other"];
    for (const code of codes) {
      for (const hint of hints) {
        expect(PHONE_CHANGE_FAILURES).toContain(
          phoneChangeFailureOf({ code, hint }),
        );
      }
    }
  });
});

describe("previousNumber", () => {
  it("keeps a number in E.164 with the +", () => {
    expect(previousNumber.parse("+972500006401")).toBe("+972500006401");
  });

  it("reads none, or anything else, as no number", () => {
    expect(previousNumber.parse(null)).toBeNull();
    expect(previousNumber.parse("972500006401")).toBeNull();
    expect(previousNumber.parse("")).toBeNull();
    expect(previousNumber.parse(42)).toBeNull();
  });
});

describe("numberToPutBack", () => {
  it("offers an Israeli mobile back, as the form reads it typed twice", () => {
    expect(numberToPutBack("+972500006402")).toBe("+972500006402");
    expect(
      parsePhoneChange({ phone: "+972500006402", again: "+972500006402" }),
    ).toEqual({ ok: true, phone: "+972500006402" });
  });

  it("offers nothing the form would refuse: none, or a number that isn't an Israeli mobile, which goes back by SQL", () => {
    expect(numberToPutBack(null)).toBeNull();
    // Set by the README's SQL, then changed from the console.
    expect(numberToPutBack("+447700900123")).toBeNull();
    expect(
      parsePhoneChange({ phone: "+447700900123", again: "+447700900123" }),
    ).toEqual({ ok: false, errors: { phone: "invalid" } });
    // A landline, which no sign-in has from the console.
    expect(numberToPutBack("+97231234567")).toBeNull();
  });
});

describe("E164", () => {
  it("is the profile's check", () => {
    expect(E164.test("+972500006401")).toBe(true);
    expect(E164.test("+447700900123")).toBe(true);
    expect(E164.test("972500006401")).toBe(false);
    expect(E164.test("+0500006401")).toBe(false);
    expect(E164.test("+9725000064011234")).toBe(false);
  });
});
