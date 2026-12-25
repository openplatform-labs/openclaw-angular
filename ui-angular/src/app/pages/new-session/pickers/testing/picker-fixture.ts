import { inputBinding, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { DraftEnvironment } from "@ui/pages/new-session/discovery.ts";
import { createRepositoryFixture } from "@ui/pages/new-session/draft-place-state.test-support.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { resolveWhereChip } from "@ui/pages/new-session/where-chip.ts";
import { expect, vi } from "vitest";
import { point } from "../../../../shared/floating/testing/fixture";
import { ProjectChip, type ProjectState } from "../project-chip";
import { WhereChip } from "../where-chip";

/** Test support only. Renders a component in the document; the functions are read reactively. */
export function render<T>(type: Type<T>, inputs: Readonly<Record<string, () => unknown>>) {
  const fixture = TestBed.createComponent(type, {
    bindings: Object.entries(inputs).map(([name, read]) => inputBinding(name, read)),
  });
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  TestBed.tick();
  return { fixture, root, instance: fixture.componentInstance };
}

/** Panels are not inside of the component that opens them. */
export const find = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);
export const findAll = <T extends Element = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
];
export function get<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Expected ${selector}`);
  }
  return element;
}
export const option = (value: string) => find<HTMLButtonElement>(`[data-value="${value}"]`);
/** Carbon's buttons have the same `disabled` and `click()`. */
export const buttonNamed = (name: string | RegExp) =>
  findAll<HTMLButtonElement>("button, cds-button").find((button) => {
    const text = (button.getAttribute("aria-label") ?? button.textContent).trim();
    return typeof name === "string" ? text === name : name.test(text);
  });
export const textOf = (selector: string) => find(selector)?.textContent.trim();
/** What a reader of the page sees, once. */
export const pageText = () => document.body.textContent.replace(/\s+/gu, " ");

export function type(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
  TestBed.tick();
}

export function keydown(target: Element, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  TestBed.tick();
  return event;
}

/** Rests the mouse on a row until its card is there. */
export async function cardOf(row: Element | null | undefined): Promise<HTMLElement> {
  const trigger = row?.closest("[data-tooltip-trigger]");
  if (!trigger) {
    throw new Error("The row has no card.");
  }
  point(trigger, "pointerenter");
  // It stands behind its row, so that Tab leads into it.
  const card = () =>
    trigger.nextElementSibling?.querySelector<HTMLElement>('[role="tooltip"]') ?? null;
  await vi.waitFor(() => expect(card()?.matches(":popover-open")).toBe(true));
  return card()!;
}

export function device(id: string, label: string, overrides: Partial<DraftEnvironment> = {}) {
  return {
    id: `node:${id}`,
    type: "node",
    label,
    status: "available",
    sessionHost: true,
    workerSlots: { total: 2, available: 1 },
    ...overrides,
  } satisfies DraftEnvironment;
}

export type WhereSelection = Partial<Parameters<typeof resolveWhereChip>[0]>;

type WherePresentation = {
  readonly gatewayName?: string;
  readonly environmentQuery?: string;
  readonly suggestedProfile?: NewSessionPlaceControlsOptions["gateway"]["suggestedProfile"];
  readonly catalogRead?: Promise<void>;
  readonly autoPlacementMode?: "least-busy" | "eligible-order";
  readonly open?: boolean;
};

/** The environment picker over a draft whose answers are fixed. */
export function whereChip(
  isAdmin: boolean,
  selection: WhereSelection = {},
  presentation: WherePresentation = {},
) {
  const state = resolveWhereChip({
    environments: [
      device("runner", "Build runner"),
      device("alpha-device", "Duplicate runner", { workerSlots: { total: 1, available: 1 } }),
      device("beta-device", "Duplicate runner", { workerSlots: { total: 1, available: 1 } }),
    ],
    cloudProfiles: [{ id: "aws", providerId: "crabbox" }],
    cloudProfileId: "",
    deviceId: "",
    ...selection,
  });
  const { state: place, browser, gateway } = createRepositoryFixture();
  Object.defineProperties(place, {
    cloudProfileId: { get: () => selection.cloudProfileId ?? "" },
    deviceId: { get: () => selection.deviceId ?? "" },
    autoDevice: { get: () => selection.autoDevice ?? false },
    cloudSelection: { get: () => ({ os: selection.os, machineClass: selection.machineClass }) },
  });
  const { modelControl } = place;
  vi.spyOn(place, "isAdmin").mockReturnValue(isAdmin);
  vi.spyOn(place, "canWrite").mockReturnValue(true);
  const hostedEnvironments = vi.spyOn(modelControl, "hostedEnvironments").mockReturnValue([]);
  vi.spyOn(modelControl, "hostedEnvironmentsLoading").mockReturnValue(false);
  vi.spyOn(modelControl, "hostEnvironmentRuntime").mockReturnValue(undefined);
  vi.spyOn(modelControl, "resolveAgentRuntime").mockReturnValue(undefined);
  vi.spyOn(modelControl, "hostEnvironmentDisabledReason").mockReturnValue(undefined);
  vi.spyOn(modelControl, "autoPlacementSelectionMode").mockReturnValue(
    presentation.autoPlacementMode ?? "least-busy",
  );
  const calls = {
    selectDevice: vi.spyOn(place, "selectDevice").mockImplementation(() => undefined),
    selectCloudProfile: vi.spyOn(place, "selectCloudProfile").mockImplementation(() => undefined),
    applyPending: vi.spyOn(place.cloudMachines, "applyPending").mockImplementation(() => undefined),
    adopt: vi.spyOn(place.suggestedCloudProfile, "adopt").mockImplementation(async () => undefined),
    changeQuery: vi.spyOn(browser, "changeEnvironmentQuery").mockImplementation(() => undefined),
    connectMachine: vi.fn<() => void>(),
    navigate: vi.fn<NewSessionPlaceControlsOptions["onNavigate"]>(),
  };
  vi.spyOn(browser, "environmentQuery", "get").mockReturnValue(presentation.environmentQuery ?? "");
  Object.defineProperties(gateway, {
    gatewayName: { value: presentation.gatewayName ?? "" },
    suggestedProfile: { value: presentation.suggestedProfile },
    cloudProfilesRead: { value: presentation.catalogRead },
    inventory: { value: { read: presentation.catalogRead, refresh: async () => {} } },
  });
  const open = signal(presentation.open ?? true);
  vi.spyOn(browser, "popoverOpen").mockImplementation((kind) => kind === "where" && open());
  vi.spyOn(browser, "popoverCallbacks").mockImplementation(() => ({
    popoverOpen: open(),
    onPopoverShow: () => open.set(true),
    onPopoverHide: () => open.set(false),
    onPopoverAfterHide: () => undefined,
  }));
  const params = (): NewSessionPlaceControlsOptions => {
    open();
    return {
      place,
      gateway,
      context: undefined,
      data: undefined,
      submitting: false,
      pendingPlacement: false,
      onConnectMachine: calls.connectMachine,
      onNavigate: calls.navigate,
      onFocusComposer: vi.fn(),
      onChange: vi.fn(),
    };
  };
  const view = render(WhereChip, { params, state: () => state });
  return { ...view, ...calls, place, hostedEnvironments, open };
}

export async function openWhereChip(...options: Parameters<typeof whereChip>) {
  const view = whereChip(...options);
  await vi.waitFor(() => expect(find(".new-session-page__environment-list")).not.toBeNull());
  return view;
}

/** The project picker over a draft that publishes its changes. */
export function projectChip(
  fixture: ReturnType<typeof createRepositoryFixture>,
  state: () => ProjectState,
  nativeTerminal: () => boolean = () => false,
) {
  const { state: place, gateway, context, changed } = fixture;
  const revision = signal(0);
  changed.mockImplementation(() => revision.update((count) => count + 1));
  const params = (): NewSessionPlaceControlsOptions => {
    revision();
    return {
      place,
      gateway,
      context,
      data: undefined,
      submitting: false,
      pendingPlacement: false,
      onConnectMachine: vi.fn(),
      onNavigate: vi.fn(),
      onFocusComposer: vi.fn(),
      onChange: changed,
    };
  };
  return render(ProjectChip, {
    params,
    state: () => {
      revision();
      return state();
    },
    nativeTerminal: () => {
      revision();
      return nativeTerminal();
    },
  });
}

export async function projectSearch(): Promise<HTMLInputElement> {
  await vi.waitFor(() => expect(find('input[type="search"]')).not.toBeNull());
  return get<HTMLInputElement>('input[type="search"]');
}
