import { expect, test } from "vitest";
import { twinOf, wayOf } from "./look-frame";

test("a real screen's link leads to its twin, or nowhere", () => {
  expect(twinOf("/home")).toBe("/design/shell");
  expect(twinOf("/schedule/swaps")).toBe("/design/shell/schedule/swaps");
  expect(twinOf("/chat/noa")).toBe("/design/chat/noa");
  expect(twinOf("/design/order-taking/floor")).toBe(
    "/design/order-taking/floor",
  );
  expect(twinOf("/orders")).toBe("/design/order-taking/floor");
  expect(twinOf("/orders/menu/places")).toBe(
    "/design/order-taking/menu/places",
  );
  expect(twinOf("/orders/till/7")).toBeNull();
  expect(twinOf("/sign-in")).toBeNull();
  expect(twinOf("/menus")).toBeNull();
});

test("a screen comes in from the side it lies on", () => {
  expect(wayOf("/design/shell", "/design/shell/me")).toBe(1);
  expect(wayOf("/design/shell/me/file", "/design/shell/me")).toBe(-1);
  expect(wayOf("/design/shell", "/design/shell")).toBe(0);
});
