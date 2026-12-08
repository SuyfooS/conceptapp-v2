import { describe, expect, it } from "vitest";
import { mergeMessages, notCarried, outermost, pickMessages } from "./messages";
import type { MessageTree } from "./wording";

const tree: MessageTree = {
  errors: { title: "משהו השתבש", retry: "לנסות שוב" },
  app: {
    signOut: "יציאה",
    team: { title: "הצוות", noName: "בלי שם", roles: { owner: "בעלים" } },
    shifts: { former: "מי שכבר לא בצוות" },
  },
};

// Fix F8: each provider sends its own part of the messages, by paths.
describe("pickMessages", () => {
  it("keeps each part as the tree's own object, in the tree's shape", () => {
    const picked = pickMessages(tree, ["app.team", "errors"]);
    expect(Object.keys(picked)).toEqual(["app", "errors"]);
    const app = picked.app as MessageTree;
    expect(app.team).toBe((tree.app as MessageTree).team);
    expect(picked.errors).toBe(tree.errors);
    expect(app.shifts).toBeUndefined();
  });

  it("takes one word without its namespace's other words", () => {
    expect(pickMessages(tree, ["app.signOut", "app.team.noName"])).toEqual({
      app: { signOut: "יציאה", team: { noName: "בלי שם" } },
    });
  });

  it("takes a path under another once, with the outer one", () => {
    const picked = pickMessages(tree, ["app.team.noName", "app.team"]);
    expect((picked.app as MessageTree).team).toBe(
      (tree.app as MessageTree).team,
    );
  });

  it("throws on a path not in the tree, or under a word", () => {
    expect(() => pickMessages(tree, ["app.nothing"])).toThrow(/app\.nothing/);
    expect(() => pickMessages(tree, ["app.signOut.more"])).toThrow(
      /under a word/,
    );
  });

  it("gives nothing for no paths", () => {
    expect(pickMessages(tree, [])).toEqual({});
  });
});

describe("mergeMessages", () => {
  const parent: MessageTree = {
    errors: { title: "משהו השתבש" },
    app: { orders: { place: { table: "שולחן" } }, signOut: "יציאה" },
  };

  it("merges at every level, the frame's words kept under the area's", () => {
    const own: MessageTree = {
      app: { orders: { outbox: { title: "נשלח" } }, team: { title: "הצוות" } },
    };
    expect(mergeMessages(parent, own)).toEqual({
      errors: { title: "משהו השתבש" },
      app: {
        orders: { place: { table: "שולחן" }, outbox: { title: "נשלח" } },
        signOut: "יציאה",
        team: { title: "הצוות" },
      },
    });
  });

  it("changes neither side, and lets its own word win", () => {
    const own: MessageTree = { app: { signOut: "להתנתק" } };
    const before = JSON.stringify([parent, own]);
    const merged = mergeMessages(parent, own);
    expect((merged.app as MessageTree).signOut).toBe("להתנתק");
    expect(JSON.stringify([parent, own])).toBe(before);
    // What only one side has is that side's own object.
    expect(merged.errors).toBe(parent.errors);
  });

  it("is the parent itself when it adds nothing", () => {
    expect(mergeMessages(parent, {})).toBe(parent);
  });
});

describe("outermost and notCarried", () => {
  it("keeps the paths none of which lies under another, each once", () => {
    expect(
      outermost(["app.team.noName", "app.team", "app.teams", "app.team", "x"]),
    ).toEqual(["app.team", "app.teams", "x"]);
  });

  it("drops what an ancestor carries already, and keeps a sibling", () => {
    expect(
      notCarried(
        ["app.team", "app.team.noName", "app.teams", "app.orders.place"],
        ["app.team", "app.orders"],
      ),
    ).toEqual(["app.teams"]);
    expect(notCarried(["a.b"], [])).toEqual(["a.b"]);
  });
});
