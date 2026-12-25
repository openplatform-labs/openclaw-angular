import { Component, signal } from "@angular/core";
import { expect, it, vi } from "vitest";
import { focused, press, renderPage } from "../../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import type { SessionGroupMenu } from "../sidebar/group-menu";
import { SessionGroupMenuPanel } from "./session-group-menu-panel";

prepareJsdomForPopovers();

@Component({
  imports: [SessionGroupMenuPanel],
  template: `
    <button id="trigger">Work</button>
    <openclaw-session-group-menu [menu]="menu()" />
  `,
})
class Host {
  readonly menu = signal<SessionGroupMenu | null>(null);
}

async function open() {
  const page = await renderPage(Host);
  const { menu } = page.host;
  const calls: string[] = [];
  const trigger = page.get("#trigger");
  trigger.focus();
  menu.set({
    anchor: { x: 10, y: 20 },
    trigger,
    group: "Work",
    label: "Actions for Work",
    entries: [
      { id: "rename-group", label: "Rename group" },
      { id: "delete-group", label: "Delete group", disabled: true, title: "No access" },
    ],
    select: vi.fn((id: string) => {
      menu.set(null);
      calls.push(id);
    }),
    close: vi.fn(() => {
      menu.set(null);
      calls.push("close");
    }),
  });
  await page.settle();
  return { page, calls, trigger };
}

it("leaves the closing to the state when a row is chosen", async () => {
  const { page, calls, trigger } = await open();
  expect(page.openNames("menu")).toEqual(["Actions for Work"]);
  expect(focused()?.dataset["value"]).toBe("rename-group");
  page.get('[data-value="rename-group"]').click();
  await page.settle();
  expect(calls).toEqual(["rename-group"]);
  expect(page.openNames("menu")).toEqual([]);
  expect(document.activeElement).toBe(trigger);
});

it("shows why a row is off, and tells the state about Escape", async () => {
  const { page, calls } = await open();
  const row = page.get('[data-value="delete-group"]');
  expect(row.title).toBe("No access");
  row.click();
  expect(calls).toEqual([]);
  press("Escape");
  await page.settle();
  expect(calls).toEqual(["close"]);
  expect(page.openNames("menu")).toEqual([]);
});
