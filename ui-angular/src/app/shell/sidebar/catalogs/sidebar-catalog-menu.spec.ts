import { TestBed } from "@angular/core/testing";
import { SESSION_MENU_OPEN_EVENT } from "@ui/components/session-progress-hovercard-target.ts";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { CatalogMenuState } from "./catalog-menu-state";
import type { CatalogSessionHost } from "./catalog-session-actions";
import { SidebarCatalogMenu } from "./sidebar-catalog-menu";
import { catalogHost, menuRequest } from "./testing/catalog-fixture";

prepareJsdomForPopovers();

const REQUEST = { ...menuRequest, canDelete: false };

function setup(patch: Partial<CatalogSessionHost> = {}) {
  const order: string[] = [];
  const menu = new CatalogMenuState(() => order.push("open"));
  const host = Object.assign(catalogHost().host, patch);
  const fixture = TestBed.createComponent(SidebarCatalogMenu);
  fixture.componentRef.setInput("host", host);
  fixture.componentRef.setInput("menu", menu);
  document.body.append(fixture.nativeElement);
  fixture.autoDetectChanges();
  const addTrigger = () => {
    const button = document.createElement("button");
    button.addEventListener(SESSION_MENU_OPEN_EVENT, () => order.push("dismiss"));
    document.body.append(button);
    return button;
  };
  return {
    host,
    menu,
    order,
    fixture,
    addTrigger,
    item: (action: string) => document.querySelector<HTMLElement>(`[data-value="${action}"]`),
    panel: () => document.querySelector<HTMLElement>('[role="menu"]'),
  };
}

afterEach(() => document.body.replaceChildren());

it.each([true, false])("follows its state (from a button: %s)", async (withTrigger) => {
  const { addTrigger, fixture, item, menu, order, panel } = setup();
  menu.open(REQUEST, 10, 20, withTrigger ? addTrigger() : null);
  expect(order).toEqual(withTrigger ? ["dismiss", "open"] : ["open"]);
  await fixture.whenStable();
  expect(item("viewer")).not.toBeNull();
  expect(panel()?.matches(":popover-open")).toBe(true);
  menu.close();
  await fixture.whenStable();
  expect(panel()?.matches(":popover-open") ?? false).toBe(false);
});

it("runs an action and closes", async () => {
  const { fixture, host, item, menu } = setup();
  menu.open(REQUEST, 10, 20);
  await fixture.whenStable();
  item("viewer")?.click();
  await fixture.whenStable();
  expect(host.onNavigate).toHaveBeenCalledWith("chat", REQUEST.navigation);
  expect(menu.isOpen()).toBe(false);
});

it("follows a host that changes while the menu is open", async () => {
  const { fixture, host, item, menu } = setup();
  menu.open(REQUEST, 10, 20);
  await fixture.whenStable();
  expect(item("terminal")?.matches(":disabled, [aria-disabled='true']")).toBe(false);
  host.terminalAvailable = false;
  fixture.componentRef.setInput("publication", {});
  await fixture.whenStable();
  expect(item("terminal")?.matches(":disabled, [aria-disabled='true']")).toBe(true);
});

it("focuses its first item and says why the terminal is not available", async () => {
  const { fixture, item, menu, panel } = setup({ terminalAvailable: false });
  menu.open({ ...REQUEST, meta: "57d" }, 10, 20);
  await fixture.whenStable();
  expect(document.activeElement).toBe(item("viewer"));
  expect(panel()?.querySelector(".session-menu__info")?.textContent?.trim()).toBe(
    "Last active 57d",
  );
  const terminal = item("terminal");
  expect(terminal?.title).toBe(
    "You can’t open this session in a terminal from this menu. Choose Open in OpenClaw instead.",
  );
  expect(terminal?.matches(":disabled, [aria-disabled='true']")).toBe(true);
  terminal?.click();
  expect(menu.isOpen()).toBe(true);
});

it("stays open, and gives the focus to the new row, when its row is replaced", async () => {
  const { addTrigger, fixture, item, menu } = setup();
  const [original, replacement] = [addTrigger(), addTrigger()];
  menu.open(REQUEST, 10, 20, original);
  await fixture.whenStable();
  const viewer = item("viewer");
  original.remove();
  menu.retargetTrigger(REQUEST.key, replacement);
  await Promise.resolve();
  await fixture.whenStable();
  expect(menu.trigger()).toBe(replacement);
  expect(item("viewer")).toBe(viewer);
  viewer?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  await fixture.whenStable();
  expect(menu.isOpen()).toBe(false);
  expect(document.activeElement).toBe(replacement);
});
