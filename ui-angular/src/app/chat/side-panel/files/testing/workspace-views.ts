import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { type Binding, inputBinding, signal, type Type } from "@angular/core";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import { sessionWorkspaceForHost } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { onTestFinished } from "vitest";
import { SessionWorkspaceRail } from "../session-workspace-rail";

/** Test support only. */
export function mountView<T>(component: Type<T>, bindings: Binding[] = []) {
  const fixture: ComponentFixture<T> = TestBed.createComponent(component, { bindings });
  const element: HTMLElement = fixture.nativeElement;
  // The next component of the test would remove an element with the id of a root.
  element.removeAttribute("id");
  document.body.append(element);
  fixture.autoDetectChanges();
  let isOpen = true;
  const close = () => {
    if (isOpen) {
      isOpen = false;
      fixture.destroy();
      element.remove();
    }
  };
  onTestFinished(close);
  return { fixture, element, close, ...queries(element) };
}

function accessibleName(element: Element): string {
  return (element.getAttribute("aria-label") ?? element.textContent ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Finds what a user sees: elements in a hidden or inert part do not count. */
export function queries(element: HTMLElement) {
  const buttons = (name: string | RegExp, root: ParentNode = element) =>
    [...root.querySelectorAll<HTMLElement>("button, [role=menuitemradio]")].filter(
      (button) =>
        !button.closest("[hidden], [inert]") &&
        (typeof name === "string"
          ? accessibleName(button) === name
          : name.test(accessibleName(button))),
    );
  return {
    buttons,
    query: (name: string | RegExp) => buttons(name)[0] ?? null,
    button(name: string | RegExp): HTMLElement {
      const found = buttons(name);
      if (found.length !== 1) {
        throw new Error(
          `${found.length} buttons are named ${String(name)}. There are: ${buttons(/./)
            .map(accessibleName)
            .join(" | ")}`,
        );
      }
      return found[0]!;
    },
  };
}

/** The list of files over fixed or replaceable properties. */
export function mountRail(initial: SessionWorkspaceProps) {
  const workspace = signal<SessionWorkspaceProps | undefined>(initial);
  const presented = signal(true);
  const view = mountView(SessionWorkspaceRail, [
    inputBinding("workspace", workspace),
    inputBinding("presented", presented),
  ]);
  TestBed.tick();
  return {
    ...view,
    workspace,
    presented,
    update(next: Partial<SessionWorkspaceProps>) {
      workspace.update((current) => (current ? { ...current, ...next } : current));
      TestBed.tick();
    },
  };
}

/** The list of files of a session, connected to the workspace store. */
export function mountSessionRail(
  host: SessionWorkspaceHost,
  options: Parameters<typeof createSessionWorkspaceProps>[1] = { expanded: true },
) {
  const props = () => createSessionWorkspaceProps(host, options);
  const view = mountRail(props());
  const stop = sessionWorkspaceForHost(host).subscribe(() => view.workspace.set(props()));
  onTestFinished(() => stop());
  return { ...view, props };
}
