import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { RolesPage } from "../roles.page";
import { createRolesContext, type RolesContextOptions } from "./roles-context";

type Control = HTMLElement & { disabled: boolean; checked?: boolean };

export const text = (element: Element | null | undefined): string =>
  (element?.textContent ?? "").replace(/\s+/gu, " ").trim();

/** Finds buttons, boxes and texts the way a person does. */
export function screen(root: ParentNode) {
  const all = <T extends Element = HTMLElement>(selector: string) => [
    ...root.querySelectorAll<T>(selector),
  ];
  const button = (label: string) =>
    all<Control>("button, cds-button").find((candidate) => text(candidate) === label);
  return {
    all,
    button,
    press: (label: string) => {
      const target = button(label);
      if (!target) throw new Error(`There is no button "${label}".`);
      target.click();
    },
    box: (label: string) => {
      const found = all<Control & { labelText: string }>("cds-checkbox").find(
        (candidate) =>
          (candidate.labelText || text(candidate)).startsWith(label) ||
          [...candidate.querySelectorAll("*")].some((part) => text(part) === label),
      );
      if (!found) throw new Error(`There is no box "${label}".`);
      return found;
    },
  };
}

/** What Carbon does on a click. jsdom does not run the label inside its shadow root. */
export function tick(box: Control, checked = !box.checked): void {
  box.checked = checked;
  box.dispatchEvent(
    new CustomEvent("cds-checkbox-changed", { bubbles: true, detail: { checked } }),
  );
}

export function choose(select: Element, option: string): void {
  const item = [
    ...select.querySelectorAll<HTMLElement & { value: string }>("cds-select-item"),
  ].find((candidate) => text(candidate) === option);
  if (!item) throw new Error(`There is no option "${option}".`);
  select.dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: item.value } }),
  );
}

export function fill(field: Element, value: string): void {
  (field as HTMLElement & { value: string }).value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

type PageOptions = RolesContextOptions & {
  search?: string;
  /** Answers from the first request on. */
  answers?: Record<string, (params: unknown) => unknown>;
};

export async function openRolesPage(options: PageOptions = {}) {
  i18n.setLocale("en");
  const dom = installDialogDom();
  const app = createRolesContext(options);
  for (const [method, answer] of Object.entries(options.answers ?? {})) {
    app.answers.set(method, answer);
  }
  const location = signal({ pathname: "/roles", search: options.search ?? "", hash: "" });
  app.navigate.mockImplementation((_route: string, target: { search?: string }) =>
    location.set({ pathname: "/roles", search: target.search ?? "", hash: "" }),
  );
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: app.context },
      { provide: APPLICATION_GATEWAY, useValue: app.context.gateway },
      {
        provide: ROUTE_PAGE,
        useValue: { location, connect: (source: RoutePageSource) => (route = source) },
      },
    ],
  });
  const fixture = TestBed.createComponent(RolesPage);
  fixture.componentRef.setInput("routeId", "roles");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
    dom.restore();
  });
  const settled = async () => {
    for (let round = 0; round < 3; round += 1) {
      await fixture.whenStable();
      await dom.completeFrames();
    }
  };
  await settled();
  return {
    ...app,
    ...screen(root),
    root,
    fixture,
    location,
    settled,
    text: () => text(root),
    dialog: () => root.querySelector<HTMLElement>("openclaw-modal-dialog"),
    status: () => route?.status().kind,
    waitFor: (assertion: () => void) =>
      vi.waitFor(async () => {
        await settled();
        assertion();
      }),
  };
}
