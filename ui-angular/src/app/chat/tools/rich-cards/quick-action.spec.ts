import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { expect, it, vi } from "vitest";
import { Menu, type MenuEntry } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { waitFor } from "../cards/testing/settle";
import { type ChatQuickAction, chatQuickActionEntries } from "./quick-action";
import { mountView } from "./testing/mount-view";

@Component({
  selector: "app-test-menu",
  imports: [Menu, MenuTrigger],
  template: `
    <button type="button" [appMenuTrigger]="menu">Open</button>
    <app-menu #menu label="Session" [items]="items()" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OpenedMenu {
  readonly items = input<readonly MenuEntry[]>([]);
}

const remove = {
  id: "delete",
  label: "Delete session",
  description: "Removes the transcript",
  icon: "trash",
  variant: "danger",
  className: "danger-row",
  onActivate: vi.fn(),
} satisfies ChatQuickAction;
const pin = {
  id: "pin",
  label: "Pinned",
  icon: "pin",
  active: true,
  disabled: true,
  onActivate: vi.fn(),
} satisfies ChatQuickAction;
const status = {
  kind: "status",
  id: "branch",
  label: "Branch",
  icon: "info",
  description: "main",
} satisfies ChatQuickAction;

it("makes the rows of a menu and keeps facts apart from actions", () => {
  const [first, second, third] = chatQuickActionEntries([remove, pin, status], false, "session:");
  expect(first).toMatchObject({
    id: "session:delete",
    label: "Delete session",
    variant: "danger",
    class: "session-menu__item",
    details: undefined,
  });
  expect(first).toMatchObject({ type: undefined });
  expect(second).toMatchObject({ type: "checkbox", checked: true, disabled: true });
  expect(third).toMatchObject({ kind: "content", id: "session:branch" });
});

it("leaves the colour of danger out of a menu about the layout", () => {
  const [entry] = chatQuickActionEntries([remove], true);
  expect(entry).toMatchObject({
    variant: undefined,
    class: "session-menu__item danger-row",
    details: undefined,
  });
});

it("draws the text, the fact and the shortcut in an open menu", async () => {
  const shortcut = KEYBOARD_SHORTCUT_COMBOS.terminalPanel;
  const { host } = mountView(OpenedMenu, {
    items: chatQuickActionEntries([{ ...remove, shortcut }, status], true),
  });
  host.querySelector("button")!.click();
  await waitFor(() => expect(document.querySelector('[data-value="delete"]')).not.toBeNull());
  const row = document.querySelector('[data-value="delete"]')!;
  expect(row.querySelector(".session-menu__text")?.textContent).toContain("Delete session");
  expect(row.querySelector(".session-menu__description")?.textContent).toBe(
    "Removes the transcript",
  );
  expect(row.querySelector("kbd.side-panel-type-option__shortcut")).not.toBeNull();
  const note = document.querySelector('[data-menu-status="branch"]')!;
  expect(note.getAttribute("role")).toBe("note");
  expect(note.textContent).toContain("main");
});
