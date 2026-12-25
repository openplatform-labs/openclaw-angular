import { SESSION_MENU_OPEN_EVENT } from "@ui/components/session-progress-hovercard-target.ts";
import { CatalogMenuState } from "./catalog-menu-state";
import { menuRequest } from "./testing/catalog-fixture";

afterEach(() => document.body.replaceChildren());
const button = () => document.body.appendChild(document.createElement("button"));

it("closes the hover card and the other menus before it opens", () => {
  const order: string[] = [];
  const trigger = button();
  trigger.addEventListener(SESSION_MENU_OPEN_EVENT, () => order.push("card"));
  const state = new CatalogMenuState(() => order.push("menus"));
  state.open(menuRequest, 10, 20, trigger);
  expect(order).toEqual(["card", "menus"]);
  expect(state.menu()).toEqual({ ...menuRequest, x: 10, y: 20 });
  expect(state.trigger()).toBe(trigger);
  expect(state.isOpen()).toBe(true);
  expect(state.isOpenFor({ ...menuRequest.key })).toBe(true);
  expect(state.isOpenFor({ ...menuRequest.key, sourceHomeId: "other" })).toBe(false);
  state.close();
  expect(state.isOpen()).toBe(false);
  expect(state.trigger()).toBeNull();
});

it("returns focus to the row that replaced the one of the menu", async () => {
  const [original, replacement] = [button(), button()];
  const state = new CatalogMenuState();
  state.open(menuRequest, 0, 0, original);
  state.retargetTrigger(menuRequest.key, replacement);
  await Promise.resolve();
  expect(state.trigger()).toBe(original);

  original.remove();
  state.retargetTrigger({ ...menuRequest.key, threadId: "other" }, replacement);
  await Promise.resolve();
  expect(state.trigger()).toBe(original);
  state.retargetTrigger(menuRequest.key, replacement);
  await Promise.resolve();
  expect(state.trigger()).toBe(replacement);
  expect(state.isOpenFor(menuRequest.key)).toBe(true);
});
