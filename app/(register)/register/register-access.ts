import { manageReach } from "@domain/manage-access";
import { holdsPermission, isStaff } from "@domain/modules";
import { cache } from "react";
import { currentMember } from "../../(app)/member";
import { currentModuleSettings, currentModules } from "../../(app)/modules";
import type { RegisterAppProps } from "./register-app";

/**
 * Who the register is for, once per request (R2): someone on the staff of a
 * business with it on who holds register.view, and what else of it is theirs
 * (register.edit runs it). Null for anyone else. A view session as a role sees
 * what that role sees, and records nothing (`/register-write`). The database
 * asks the same on every read and write.
 */
export const registerAccess = cache(
  async (): Promise<Omit<RegisterAppProps, "day" | "menu"> | null> => {
    const [member, enabled] = await Promise.all([
      currentMember(),
      currentModules(),
    ]);
    const membership = member?.membership;
    if (!member || !membership || !enabled.includes("register")) return null;
    const { business, role, perms } = membership;
    const viewer = { role, perms };
    if (!isStaff(role) || !holdsPermission(viewer, "register.view")) {
      return null;
    }
    const settings = await currentModuleSettings("register");
    const runs = holdsPermission(viewer, "register.edit");
    return {
      business: {
        id: business.id,
        name: business.name,
        accent: business.accent,
        timeZone: business.place.timeZone,
      },
      userId: member.userId,
      runs,
      settings: {
        nameRule: settings.customerName,
        openingAgorot: settings.openingCash * 100,
        vatExempt: settings.vatExempt,
      },
      settingsHref:
        runs && manageReach(membership) !== null ? "/manage/register" : null,
      clockHref: enabled.includes("time_clock") ? "/clock" : null,
    };
  },
);
