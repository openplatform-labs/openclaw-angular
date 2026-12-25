import { type Type } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { i18n } from "@ui/i18n/index.ts";
import type { AccessHost } from "@ui/pages/access/access-host.ts";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import type { StatusResult } from "@ui/pages/access/types.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SelectPicker } from "../../../shared/select/select-picker";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { createRolesContext } from "../../roles/testing/roles-context";
import { screen, text } from "../../roles/testing/roles-page";
import { ACCESS_HOST } from "../access-host.token";
import { People } from "../people/people";

export { choose, fill, screen, text } from "../../roles/testing/roles-page";

type Answer = (method: string, params?: Record<string, unknown>) => unknown;

/** A host whose requests `answer` serves. */
export function createHost(answer: Answer) {
  const request = vi.fn(async (method: string, params?: Record<string, unknown>) =>
    answer(method, params),
  );
  const subscribers = new Set<() => void>();
  const events = new Map<string, Set<(payload: unknown) => void>>();
  const connection = { connected: true, canAdmin: true };
  const row: { key: string; derivedTitle?: string } = {
    key: "agent:main:trip",
    derivedTitle: "Trip ideas",
  };
  // SAFETY: the page reads only these members, and `request` answers with test data.
  const host = {
    redact: (value: string) => value.replace(/Bearer \S+/gu, "Bearer [redacted]"),
    signal: new AbortController().signal,
    get connection() {
      return { ...connection };
    },
    request,
    bindRequest: () => request,
    pageHref: (params: AccessParams = {}) =>
      `/console/access${Object.keys(params).length ? `?${new URLSearchParams(params)}` : ""}`,
    subscribe: (listener: () => void) => {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    onEvent: (event: string, listener: (payload: unknown) => void) => {
      const listeners = events.get(event) ?? new Set();
      events.set(event, listeners);
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sessions: { rows: [row], normalizeKey: (key: string) => key },
    agents: { defaultId: "main", selectedId: "main", loadIdentities: vi.fn() },
    config: { canPatch: true, patch: vi.fn(async () => ({ saved: true })) },
  } as unknown as AccessHost;
  return {
    host,
    request,
    subscribers,
    events,
    /** The session that a device of the tests runs. */
    session: row,
    /** The writes, as method and parameters. */
    writes: () => request.mock.calls.filter(([method]) => method === "openclawId.authority"),
    emit: () => events.get("openclawId.people.changed")?.forEach((listener) => listener({})),
    connect: (next: Partial<typeof connection>) => {
      Object.assign(connection, next);
      subscribers.forEach((listener) => listener());
    },
  };
}

/** Answers with one state after the other, and stays at the last one. */
export function servePeople(statuses: StatusResult[], submitted: unknown = {}): Answer {
  const queue = [...statuses];
  let last = queue[0];
  return (method) => {
    if (method === "openclawId.status") {
      last = queue.length > 1 ? queue.shift() : queue[0];
      const { linked, hostname } = last?.link ?? {};
      return { ...last, link: { linked, hostname } };
    }
    return method === "openclawId.people" ? { link: last?.link } : submitted;
  };
}

export type Harness = ReturnType<typeof createHost>;

function settle<T>(fixture: ComponentFixture<T>, frames: () => Promise<void>) {
  return async (): Promise<void> => {
    for (let round = 0; round < 3; round += 1) {
      await fixture.whenStable();
      await frames();
    }
  };
}

export async function mountAccess<T>(
  component: Type<T>,
  harness: Harness,
  inputs: Record<string, unknown> = {},
  providers: unknown[] = [],
) {
  i18n.setLocale("en");
  const dom = installDialogDom();
  prepareJsdomForPopovers();
  TestBed.configureTestingModule({
    providers: [
      { provide: ACCESS_HOST, useValue: harness.host },
      { provide: APPLICATION_CONTEXT, useValue: createAppContext() },
      ...(providers as []),
    ],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    fixture.destroy();
  };
  onTestFinished(() => {
    destroy();
    root.remove();
    dom.restore();
  });
  const settled = settle(fixture, dom.completeFrames);
  await settled();
  return {
    ...harness,
    ...screen(root),
    dom,
    root,
    fixture,
    destroy,
    settled,
    text: () => text(root),
    find: <E extends Element = HTMLElement>(selector: string) => root.querySelector<E>(selector),
    set: async (name: string, value: unknown) => {
      fixture.componentRef.setInput(name, value);
      await settled();
    },
    /** The role picker of the form, or of the row inside `selector`. */
    rolePicker: (selector = ""): SelectPicker => {
      const found = fixture.debugElement
        .queryAll(By.directive(SelectPicker))
        .find(({ nativeElement }) => !selector || (nativeElement as Element).closest(selector));
      if (!found) throw new Error("There is no role picker.");
      return found.componentInstance as SelectPicker;
    },
    dialog: () => root.querySelector<HTMLElement>("openclaw-modal-dialog"),
    waitFor: (assertion: () => void) =>
      vi.waitFor(async () => {
        await settled();
        assertion();
      }),
  };
}

function createAppContext(): unknown {
  const { context } = createRolesContext();
  const none = () => () => undefined;
  return Object.assign(context, {
    agentIdentity: { entries: () => [], get: () => undefined, subscribe: none },
  });
}

/** The people part of the page. */
export function openPeople(answer: Answer, params: AccessParams = {}) {
  return mountAccess(People, createHost(answer), { params });
}
