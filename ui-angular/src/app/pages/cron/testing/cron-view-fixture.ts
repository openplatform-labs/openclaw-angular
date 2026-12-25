import { signal, type Type, type WritableSignal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { DEFAULT_CRON_FORM } from "@ui/lib/cron/editor-state.ts";
import { expect, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import type { ApplicationRuntime } from "../../../core/runtime/application-runtime";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { CronFormState, CronProps } from "../cron-props";
import { CronView } from "../shell/cron-view";
import {
  createCronContext,
  createCronGateway,
  cronClient,
  type CronGateway,
} from "../state/testing/cron-fixture";

/** Call it once at the top of a spec. */
export function prepareJsdomForCron(): void {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
}

/** Test support only. From ui/src/pages/cron/view.test-support.ts. */
export function createCronProps(overrides: Partial<CronProps> = {}): CronProps {
  const { createOpen, editingJob, jobs } = overrides;
  return {
    listError: null,
    canManage: true,
    connected: true,
    status: { enabled: true, triggersEnabled: true, jobs: jobs?.length ?? 0 },
    jobs: [],
    error: null,
    statusError: null,
    notice: null,
    busy: false,
    form: { ...DEFAULT_CRON_FORM },
    gateway: null,
    fieldErrors: {},
    canSubmit: true,
    editingJob: null,
    cloning: false,
    createOpen: false,
    activityOpen: false,
    unresolvedJob: false,
    detailTab: "settings",
    channels: [],
    channelLabels: {},
    runs: [],
    runsState: "ready",
    runsError: null,
    runsHasMore: false,
    runsLoadingMore: false,
    runsStatuses: [],
    runsDeliveryStatuses: [],
    runsQuery: "",
    runsSortDir: "desc",
    agentsList: null,
    models: { catalog: undefined, agent: undefined },
    timezoneSuggestions: [],
    deliveryToSuggestions: [],
    failureAlertToSuggestions: [],
    accountSuggestions: [],
    mode: editingJob ? "job" : createOpen ? "create" : "overview",
    onOpenJobSettings: () => undefined,
    onCancelEdit: () => undefined,
    onFormChange: () => undefined,
    onRefresh: () => Promise.resolve(),
    onSubmit: () => undefined,
    onOpenCreate: () => undefined,
    onClosePanel: () => undefined,
    onClone: () => undefined,
    onToggle: () => undefined,
    onRun: () => undefined,
    onApplyReviewOffer: () => undefined,
    onRemove: async () => undefined,
    onLoadMoreRuns: () => undefined,
    onRetryRuns: () => undefined,
    onRunsFiltersChange: () => undefined,
    ...overrides,
  };
}

/** The part of the application that the views read. */
export function provideCronView(gateway?: CronGateway) {
  const source = gateway ?? createCronGateway(cronClient(async () => ({})));
  const { context } = createCronContext(source.gateway);
  const sessions = {
    state: { result: null, resultCached: false },
    subscribe: () => () => undefined,
  };
  TestBed.configureTestingModule({
    providers: [
      // SAFETY: the automations page reads only these members of the runtime.
      {
        provide: APPLICATION_RUNTIME,
        useValue: { ...context, sessions } as unknown as ApplicationRuntime,
      },
      { provide: APPLICATION_CONTEXT, useExisting: APPLICATION_RUNTIME },
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
    ],
  });
  return source;
}

export type Rendered<Component> = {
  readonly fixture: ComponentFixture<Component>;
  readonly root: HTMLElement;
  readonly props: WritableSignal<CronProps>;
  /** Changes the props as the page does, with a new object. */
  update(patch: Partial<CronProps>): Promise<void>;
};

/** Draws one of the views, which all take their data in `props`. */
export async function renderPart<Component>(
  component: Type<Component>,
  overrides: Partial<CronProps> = {},
  inputs: Record<string, unknown> = {},
): Promise<Rendered<Component>> {
  const props = signal(createCronProps(overrides));
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.componentRef.setInput("props", props());
  document.body.append(fixture.nativeElement as HTMLElement);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return {
    fixture,
    root: fixture.nativeElement as HTMLElement,
    props,
    async update(patch) {
      props.update((previous) => ({ ...previous, ...patch }));
      fixture.componentRef.setInput("props", props());
      await fixture.whenStable();
    },
  };
}

/** Draws the page, and waits for the part that loads by itself. */
export async function renderCronView(overrides: Partial<CronProps> = {}) {
  const view = await renderPart(CronView, overrides);
  // The first import of a part takes long on a busy machine.
  await vi.waitFor(() => expect(view.root.querySelector("app-loading-state")).toBeNull(), 20_000);
  await view.fixture.whenStable();
  return view;
}

export function renderEditor(form: Partial<CronFormState> = {}, props: Partial<CronProps> = {}) {
  return renderCronView({
    ...props,
    createOpen: true,
    form: { ...DEFAULT_CRON_FORM, ...form },
  });
}

export function testId(id: string): string {
  return `[data-test-id="${id}"]`;
}

export function get<Found extends HTMLElement = HTMLElement>(
  root: ParentNode,
  selector: string,
): Found {
  const found = root.querySelector<Found>(selector);
  expect(found, selector).not.toBeNull();
  // SAFETY: checked in the line above.
  return found!;
}

/** The text without the spaces of the template. */
export function textOf(root: ParentNode, selector: string): string | undefined {
  return root.querySelector(selector)?.textContent?.replaceAll(/\s+/gu, " ").trim();
}

/** A button of Carbon or of the browser, by what it says. */
export function buttonOf(root: ParentNode, label: string) {
  return [...root.querySelectorAll<HTMLElement & { disabled: boolean }>("button, cds-button")].find(
    (button) => button.textContent?.replaceAll(/\s+/gu, " ").trim() === label,
  );
}

export function rowOf(root: ParentNode, label: string) {
  return [...root.querySelectorAll<HTMLElement>(".settings-row")].find((row) =>
    row.querySelector(".settings-row__title")?.textContent?.includes(label),
  );
}

export function type(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
