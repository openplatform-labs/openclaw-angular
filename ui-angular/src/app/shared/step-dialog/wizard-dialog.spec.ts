import { Component, signal } from "@angular/core";
import {
  type ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from "@angular/core/testing";
import type { ModelSetupWizardState } from "@ui/pages/model-setup/state.ts";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { button, installDialogDom, openModals, press } from "../dialogs/testing/dialog-dom";
import { delegateCarbonFocus, typeInto } from "../model/testing/carbon-fields";
import { WizardDialog, type WizardViewProps } from "./wizard-dialog";

type StepState = Extract<ModelSetupWizardState, { phase: "step" }>;

const stepState = (step: StepState["step"], more: Partial<StepState> = {}): StepState => ({
  phase: "step",
  authChoice: "synthetic-provider",
  step,
  busy: false,
  validationError: null,
  ...more,
});
const REDIRECT = {
  id: "oauth",
  type: "progress",
  executor: "gateway",
  externalUrl: "https://example.test/authorize",
} as const;

@Component({
  imports: [WizardDialog],
  template: `
    <button id="opener">Sign in</button>
    <app-wizard-dialog [wizard]="wizard()" [browserSignIn]="browserSignIn()"
      ><p id="extra">Two models</p></app-wizard-dialog
    >
  `,
})
class Host {
  readonly wizard = signal<WizardViewProps>({
    mode: "auth",
    state: { phase: "idle" },
    refreshWarning: null,
    cancellationNotice: null,
    value: undefined,
    onValueChange: vi.fn((value: unknown) => this.set({ value })),
    onAnswer: vi.fn(),
    onCancel: vi.fn(),
    onClose: vi.fn(),
  });
  readonly browserSignIn = signal(false);

  set(props: Partial<WizardViewProps>): void {
    this.wizard.update((current) => ({ ...current, ...props }));
  }
}

let dom: ReturnType<typeof installDialogDom>;
let fixture: ComponentFixture<Host>;
const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);
const text = (selector = "openclaw-modal-dialog") =>
  find(selector)?.textContent.replace(/\s+/gu, " ").trim() ?? "";
const labels = (selector: string) =>
  [...document.querySelectorAll(`${selector} :is(cds-button, button)`)].map((element) =>
    element.textContent.trim(),
  );
const host = () => fixture.componentInstance;

async function settle(): Promise<void> {
  await fixture.whenStable();
  await dom.completeFrames();
  await fixture.whenStable();
}

async function render(props: Partial<WizardViewProps>): Promise<void> {
  fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement as HTMLElement);
  fixture.autoDetectChanges();
  find("#opener")!.focus();
  await show(props);
}

async function show(props: Partial<WizardViewProps>): Promise<void> {
  host().set(props);
  await settle();
}

describe("WizardDialog", () => {
  beforeAll(delegateCarbonFocus);
  beforeEach(() => {
    dom = installDialogDom();
  });
  afterEach(() => {
    vi.useRealTimers();
    dom.restore();
  });

  it("takes no place among the content around it", async () => {
    await render({});
    expect(find("app-wizard-dialog")!.style.display).toBe("contents");
  });

  it("is open from the start until the owner closes it", async () => {
    await render({});
    expect(openModals()).toHaveLength(0);
    await show({ admissionPending: true });
    expect(openModals()).toHaveLength(1);
    expect(text('[role="status"]')).toBe("Starting provider sign-in…");
    press("Escape");
    await settle();
    expect(host().wizard().onCancel).toHaveBeenCalledOnce();
    expect(host().wizard().onClose).not.toHaveBeenCalled();
    expect(openModals()).toHaveLength(1);

    await show({ admissionPending: false, state: { phase: "cancelled", message: "Canceled" } });
    expect(text('[role="alert"]')).toBe("Canceled");
    expect(document.activeElement).toBe(find('[aria-label="Close"]'));
    press("Escape");
    expect(host().wizard().onClose).toHaveBeenCalledOnce();
    await show({ state: { phase: "idle" } });
    expect(openModals()).toHaveLength(0);
    expect(document.activeElement).toBe(find("#opener"));
  });

  it("keeps the field and its draft while an answer is on its way", async () => {
    await render({
      state: stepState({ id: "code", type: "text", message: "Access code" }),
      value: "initial",
    });
    const dialog = find("openclaw-modal-dialog");
    const field = find<HTMLElementTagNameMap["cds-text-input"]>("#model-setup-wizard-text-input")!;
    expect(document.activeElement).toBe(field);
    typeInto(field, "initial typed");
    await settle();
    expect(host().wizard().value).toBe("initial typed");
    await show({ busy: true });
    expect(find("#model-setup-wizard-text-input")).toBe(field);
    expect([field.value, field.readonly]).toEqual(["initial typed", true]);
    expect(text("app-step-status")).toContain("Working");
    expect((button("Cancel") as HTMLButtonElement).disabled).toBe(false);
    button("Cancel").focus();
    await show({ busy: false });
    expect(field.readonly).toBe(false);
    expect(find("openclaw-modal-dialog")).toBe(dialog);
    button("Submit").click();
    expect(host().wizard().onAnswer).toHaveBeenCalledExactlyOnceWith("initial typed");
    button("Cancel").click();
    expect(host().wizard().onCancel).toHaveBeenCalledOnce();
  });

  it("moves the focus to what each step needs, up to the result", async () => {
    const startChat = vi.fn();
    await render({
      state: stepState({
        id: "consent",
        type: "select",
        message: "Runs on this host.\n\nHost permissions apply.",
        options: [{ value: "continue", label: "Continue" }],
      }),
    });
    const wizard = find(".wizard");
    expect(document.activeElement?.textContent.trim()).toBe("Continue");
    const code = { ...REDIRECT, id: "device", deviceCode: { code: "ABCD-1234" } };
    await show({ state: stepState(code, { busy: true }) });
    expect(document.activeElement?.textContent.trim()).toBe("Reopen browser tab");
    expect(text("code")).toBe("ABCD-1234");
    expect(document.querySelectorAll("app-sign-in-badge app-spinner")).toHaveLength(1);

    const done = { label: "Start a new chat", onClick: startChat };
    await show({
      state: { phase: "done" },
      doneMessage: "Provider is connected",
      doneDescription: "Its models are ready.",
      doneAction: done,
    });
    expect(find(".wizard")).toBe(wizard);
    expect([text(".done h2"), text(".done p"), text("#extra")]).toEqual([
      "Provider is connected",
      "Its models are ready.",
      "Two models",
    ]);
    expect(labels("openclaw-modal-actions")).toEqual(["Close", "Start a new chat"]);
    const primary = find<HTMLButtonElement>("[data-login-start-chat]")!;
    expect(document.activeElement).toBe(primary);
    primary.click();
    expect(startChat).toHaveBeenCalledOnce();
    await show({ doneAction: { ...done, disabled: true } });
    expect(find("[data-login-start-chat]")).toBe(primary);
    expect(primary.getAttribute("aria-busy")).toBe("true");
    primary.click();
    expect(startChat).toHaveBeenCalledOnce();
    button("Close").click();
    expect(host().wizard().onClose).toHaveBeenCalledOnce();
  });

  it("has only a corner button for a sign-in in the browser", async () => {
    await render({ state: { ...stepState(REDIRECT, { busy: true }), authLabel: "Linear" } });
    expect(text("h2")).toBe("Continue in your browser");
    expect(text('app-browser-sign-in [role="status"]')).toBe("Waiting for Linear…");
    expect(find("openclaw-modal-actions")).toBeNull();
    find('[aria-label="Cancel sign-in"]')!.click();
    expect(host().wizard().onCancel).toHaveBeenCalledOnce();
  });

  it("shows the sign-in from the start when the tab opens by itself", async () => {
    await render({ state: { phase: "starting" } as ModelSetupWizardState });
    expect(find("app-browser-sign-in")).toBeNull();
    host().browserSignIn.set(true);
    await settle();
    const view = find("app-browser-sign-in");
    expect(find("app-browser-sign-in a")!.getAttribute("aria-disabled")).toBe("true");
    await show({ state: stepState(REDIRECT, { busy: true }) });
    expect(find("app-browser-sign-in")).toBe(view);
    expect(find("app-browser-sign-in a")!.getAttribute("href")).toBe(REDIRECT.externalUrl);
  });

  it("says why the last cancel failed, and keeps the step", async () => {
    await render({ state: stepState({ id: "note", type: "note", message: "Read this" }) });
    await show({ cancellationNotice: "Couldn’t cancel", refreshWarning: "Not up to date" });
    expect(
      [...document.querySelectorAll("app-inline-alert")].map((alert) => alert.textContent.trim()),
    ).toEqual(["Not up to date", "Couldn’t cancel"]);
    expect(text("app-step-message")).toBe("Read this");
  });

  it.each([
    ["device_code_expired", "Start sign-in again", "retry"],
    ["consent_denied", "Retry this step", "retry"],
    ["callback_port_busy", "Open settings", "settings"],
    ["rate_limited", undefined, "Wait a few minutes, then start sign-in again."],
    ["admin_blocked", undefined, "Ask your administrator to allow this sign-in."],
  ] as const)("offers the way on after %s", async (reason, label, outcome) => {
    const recovery = { onRetry: vi.fn(), onOpenSettings: vi.fn() };
    await render({
      state: { phase: "error", message: "The provider said no.", reason },
      recovery,
    });
    expect(text('[role="alert"]')).toContain("The provider said no.");
    expect(find("app-copy-button")).not.toBeNull();
    if (!label) {
      expect(find("openclaw-modal-actions")).toBeNull();
      expect(text('[role="alert"]')).toContain(outcome);
      return;
    }
    expect(labels("openclaw-modal-actions")).toEqual(["Close", label]);
    button(label).click();
    expect(
      outcome === "settings" ? recovery.onOpenSettings : recovery.onRetry,
    ).toHaveBeenCalledOnce();
  });

  it("offers no way on that the owner does not have", async () => {
    await render({ state: { phase: "error", message: "No", reason: "consent_denied" } });
    expect(find("openclaw-modal-actions")).toBeNull();
    await show({ mode: "prepare" });
    expect(find("app-copy-button")).toBeNull();
  });

  it.each([
    ["progress", false],
    ["text", true],
  ] as const)("says why a sign-in with a %s step has not finished", async (type, pastes) => {
    const message = "Sign-in was not allowed.";
    await render({
      state: stepState(
        {
          ...REDIRECT,
          type,
          executor: type === "progress" ? "gateway" : "client",
          progressMessage: message,
          reason: "consent_denied",
        },
        { externalAuthInput: pastes },
      ),
    });
    const alerts = [...document.querySelectorAll('[role="alert"]')];
    expect(alerts.map((alert) => alert.textContent.trim())).toEqual([message]);
    expect(find("app-browser-sign-in")?.contains(alerts[0]!) ?? false).toBe(!pastes);
    if (pastes) {
      const field = find<HTMLElementTagNameMap["cds-text-input"]>("cds-text-input")!;
      expect(field.invalid).toBe(true);
      expect(field.contains(alerts[0]!)).toBe(true);
    }
  });

  it("offers a reload when the controls do not load", async () => {
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
    const reach = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", reach);
    await render({ state: stepState({ id: "note", type: "note", message: "Read this" }) });
    expect(text('[aria-busy="true"]')).toBe("Loading…");
    const [controls] = await fixture.getDeferBlocks();
    await controls!.render(DeferBlockState.Error);
    await settle();
    expect(text('[role="alert"]')).toContain("Reload");
    button("Reload").click();
    await vi.waitFor(() => expect(reach).toHaveBeenCalled());
  });
});
