import type { ModuleKey } from "@domain/modules";
import { describe, expect, it } from "vitest";
import { DRAWER_PATHS, type DrawerInput, drawerSections } from "./drawer";

const ALL: ModuleKey[] = [
  "scheduling",
  "time_clock",
  "lists",
  "chat",
  "notifications",
  "insights",
  "employee_files",
  "calendar",
];

const WORKER = [
  "scheduling.view",
  "lists.view",
  "chat.use",
  "insights.view",
  "calendar.view",
];

const MANAGER = [
  ...WORKER,
  "schedule.edit",
  "schedule.publish",
  "clock.edit",
  "lists.manage",
  "lists.send",
  "chat.announce",
  "chat.send_documents",
  "team.view",
  "team.edit",
  "manage.view",
  "manage.edit",
];

function keys(input: Partial<DrawerInput> & Pick<DrawerInput, "viewer">) {
  return drawerSections({
    enabled: ALL,
    viewing: false,
    departments: false,
    ...input,
  }).map((section) => ({
    section: section.key,
    links: section.links.map((link) => link.key),
  }));
}

describe("the side menu's screens", () => {
  it("gives a worker their own screens and none of the managers'", () => {
    expect(keys({ viewer: { role: "worker", perms: WORKER } })).toEqual([
      { section: "scheduling", links: ["shifts", "availability"] },
      { section: "clock", links: ["clockHistory"] },
      { section: "chat", links: ["announcements", "documents"] },
      {
        section: "personal",
        links: ["calendar", "file", "notifications", "notificationSettings"],
      },
    ]);
  });

  it("gives a manager the screens their keys open", () => {
    expect(keys({ viewer: { role: "manager", perms: MANAGER } })).toEqual([
      {
        section: "scheduling",
        links: ["shifts", "availability", "build", "teamAvailability", "swaps"],
      },
      { section: "clock", links: ["clockHistory", "teamHours", "clockCode"] },
      {
        section: "lists",
        links: ["listsToday", "listsSend", "listsTemplates"],
      },
      { section: "chat", links: ["announcements", "documents"] },
      { section: "manage", links: ["insights", "team", "manage", "activity"] },
      {
        section: "personal",
        links: ["calendar", "file", "notifications", "notificationSettings"],
      },
    ]);
  });

  it("gives an owner roles, pay and who sees it", () => {
    const owner = keys({ viewer: { role: "owner", perms: [] } });
    expect(owner.find((s) => s.section === "manage")?.links).toEqual([
      "insights",
      "team",
      "manage",
      "roles",
      "access",
      "activity",
    ]);
    expect(owner.find((s) => s.section === "clock")?.links).toContain(
      "teamHours",
    );
  });

  it("follows a role whose schedule is hidden", () => {
    const hidden = keys({
      viewer: {
        role: "worker",
        perms: WORKER.filter((p) => p !== "scheduling.view"),
      },
    });
    expect(hidden.map((s) => s.section)).not.toContain("scheduling");
  });

  it("leaves out a module that is off", () => {
    const sections = keys({
      viewer: { role: "manager", perms: MANAGER },
      enabled: ["scheduling"],
    }).map((s) => s.section);
    expect(sections).toEqual(["scheduling", "manage"]);
  });

  it("leaves out the screens that are the person's own while viewing as a role", () => {
    const viewing = keys({
      viewer: { role: "worker", perms: WORKER },
      viewing: true,
    });
    // The profile is the menu's first row; of the rest only the calendar
    // shows, as the role sees the business's events.
    expect(viewing.find((s) => s.section === "personal")?.links).toEqual([
      "calendar",
    ]);
    expect(viewing.find((s) => s.section === "scheduling")?.links).toEqual([
      "shifts",
    ]);
  });

  it("gives an accountant only their own and the team's files, not the staff's screens", () => {
    const accountant = keys({
      viewer: { role: "accountant", perms: ["clock.payroll", "people.files"] },
    });
    expect(accountant.map((s) => s.section)).toEqual(["manage", "personal"]);
    expect(accountant[0]?.links).toEqual(["team"]);
  });

  it("offers the department screen only once it is on", () => {
    const manager = { role: "manager", perms: MANAGER } as const;
    expect(
      keys({ viewer: manager }).find((s) => s.section === "manage")?.links,
    ).not.toContain("departments");
    expect(
      keys({ viewer: manager, departments: true }).find(
        (s) => s.section === "manage",
      )?.links,
    ).toContain("departments");
  });

  it("leads only to screens that exist", async () => {
    const { readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const root = join(import.meta.dirname);
    const pages = new Set<string>();
    function walk(dir: string, route: string) {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) {
          const part = name.startsWith("(") ? "" : `/${name}`;
          walk(full, route + part);
        } else if (name === "page.tsx") {
          pages.add(route || "/");
        }
      }
    }
    walk(root, "");
    for (const [key, href] of Object.entries(DRAWER_PATHS)) {
      if (key === "departments") continue;
      expect(pages, key).toContain(href);
    }
  });
});
