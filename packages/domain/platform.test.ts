import { describe, expect, it } from "vitest";
import {
  consolePayAccess,
  consoleRolesAccess,
  PLATFORM_ACTIONS,
  PLATFORM_ROLES,
  platformCan,
} from "./platform";

describe("platformCan", () => {
  it("lets a platform admin do everything", () => {
    for (const action of PLATFORM_ACTIONS) {
      expect(platformCan("platform_admin", action)).toBe(true);
    }
  });

  it.each([
    "businesses.read",
    "businesses.create",
    "businesses.edit",
    "businesses.view_as",
    "staff.invite",
  ] as const)("lets an onboarder %s", (action) => {
    expect(platformCan("onboarder", action)).toBe(true);
  });

  it.each([
    "businesses.delete",
    "templates.edit",
    "billing.manage",
    "health.read",
  ] as const)("does not let an onboarder %s", (action) => {
    expect(platformCan("onboarder", action)).toBe(false);
  });

  it("keeps a sign-in number's change with platform admins", () => {
    expect(platformCan("platform_admin", "staff.phone")).toBe(true);
    expect(platformCan("onboarder", "staff.phone")).toBe(false);
    expect(platformCan(null, "staff.phone")).toBe(false);
  });

  it("lets someone off the team do nothing", () => {
    for (const action of PLATFORM_ACTIONS) {
      expect(platformCan(null, action)).toBe(false);
    }
  });
});

describe("consolePayAccess", () => {
  it("lets every role that invites people change who sees pay", () => {
    // Inviting an accountant, who always sees pay, is already theirs.
    for (const role of ["platform_admin", "onboarder"] as const) {
      expect(platformCan(role, "staff.invite")).toBe(true);
      expect(consolePayAccess(role)).toBe("change");
    }
  });

  it("gives nothing to someone off the team", () => {
    expect(consolePayAccess(null)).toBeNull();
  });
});

describe("consoleRolesAccess", () => {
  it("is gated as who sees pay: every role that invites people changes it", () => {
    for (const role of [...PLATFORM_ROLES, null]) {
      expect(consoleRolesAccess(role)).toBe(consolePayAccess(role));
    }
    expect(consoleRolesAccess("onboarder")).toBe("change");
    expect(consoleRolesAccess(null)).toBeNull();
  });
});
