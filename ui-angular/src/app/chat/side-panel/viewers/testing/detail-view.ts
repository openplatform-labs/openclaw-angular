import { TestBed } from "@angular/core/testing";
import type { ChatDetailPanelContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { onTestFinished, vi } from "vitest";
import { createGatewayFixture } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { mountView } from "../../../media/players/testing/player-page";
import { eventually } from "../../../media/previews/testing/preview-page";
import { ChatDetailPanel } from "../chat-detail-panel";
import { FILE_EDITOR } from "../file-editor";
import { scriptedEditors } from "./scripted-editor";

/** Test support only. What jsdom does not have. */
export function stubLayoutObservers(): void {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
}

/** The detail panel as an element of the page, with a scripted editor. */
export function mountDetailView(
  content: ChatDetailPanelContent | null,
  inputs: Record<string, unknown> = {},
  loadEditor?: () => Promise<void>,
) {
  const editors = scriptedEditors(loadEditor);
  TestBed.configureTestingModule({
    providers: [
      { provide: FILE_EDITOR, useValue: editors.provide },
      { provide: APPLICATION_GATEWAY, useValue: createGatewayFixture().gateway },
    ],
  });
  const view = mountView(ChatDetailPanel, { content, ...inputs });
  onTestFinished(() => view.remove());
  const query = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
    view.element.querySelector<T>(selector);
  const get = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const found = query<T>(selector);
    if (!found) {
      throw new Error(`Not found: ${selector}`);
    }
    return found;
  };
  const nameOf = (element: Element) =>
    element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
  const buttons = (name: string) =>
    [...view.element.querySelectorAll<HTMLButtonElement>("button")].filter(
      (button) => nameOf(button) === name && !button.closest("[hidden]"),
    );
  return {
    ...view,
    editors: editors.mounted,
    query,
    get,
    all: (selector: string) => [...view.element.querySelectorAll<HTMLElement>(selector)],
    hasButton: (name: string) => buttons(name).length > 0,
    button(name: string): HTMLButtonElement {
      const [button] = buttons(name);
      if (!button) {
        const names = [...view.element.querySelectorAll("button")].map(nameOf).join(", ");
        throw new Error(`No button "${name}" among: ${names}`);
      }
      return button;
    },
    press(name: string) {
      this.button(name).click();
      TestBed.tick();
    },
    /** The rows of the menu that is open. */
    menuItem(label: string): HTMLElement {
      const item = [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find(
        (row) => row.textContent?.trim().startsWith(label),
      );
      if (!item) {
        throw new Error(`No menu item "${label}"`);
      }
      return item;
    },
    async editorReady() {
      await eventually(() => {
        if (!editors.mounted.at(-1) || editors.mounted.at(-1)?.destroyed) {
          throw new Error("No editor is mounted.");
        }
      });
      return editors.mounted.at(-1)!;
    },
  };
}
