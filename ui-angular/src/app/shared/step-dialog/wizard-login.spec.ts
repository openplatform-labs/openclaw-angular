import { Component } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createWizardLogin } from "../../pages/model-providers/state/wizard-login";
import { button, installDialogDom, openModals } from "../dialogs/testing/dialog-dom";
import { delegateCarbonFocus, typeInto } from "../model/testing/carbon-fields";
import { WizardLogin } from "./wizard-login";

type Field = HTMLElementTagNameMap["cds-text-input"];

const request = vi.fn<(method: string, params?: unknown) => Promise<unknown>>();

@Component({
  imports: [WizardLogin],
  template: `
    <button id="opener" [disabled]="login.state().phase !== 'idle'">Sign in</button>
    <app-wizard-login [login]="login" [options]="{ doneMessage: 'Signed in' }" />
  `,
})
class Host {
  readonly login = createWizardLogin({
    getClient: () => ({ request }) as unknown as GatewayBrowserClient,
    getAgentId: () => "main",
    onClose: () => this.login.reset(),
    requestFailedMessage: () => "failed",
    sessionExpiredMessage: () => "expired",
  });
}

let dom: ReturnType<typeof installDialogDom>;
let fixture: ComponentFixture<Host>;
const field = () => document.querySelector<Field>("cds-text-input")!;
const secret = () => document.querySelector<HTMLInputElement>("app-sensitive-input input")!;
const page = () => document.body.textContent;

async function settle(): Promise<void> {
  await fixture.whenStable();
  await dom.completeFrames();
  await fixture.whenStable();
}

/** The gateway: `steps` in order, then done. */
function gateway(steps: object[], cancel: () => Promise<unknown>): void {
  const next = [...steps];
  request.mockImplementation(async (method) => {
    if (method === "models.authLogin") {
      return { sessionId: "00000000-0000-4000-8000-000000000003", done: false, status: "running" };
    }
    if (method === "wizard.next") {
      const step = next.shift();
      return step ? { done: false, status: "running", step } : { done: true, status: "done" };
    }
    if (method === "wizard.cancel") return await cancel();
    if (method === "wizard.status") return { status: "cancelled" };
    throw new Error(`Unexpected request: ${method}`);
  });
}

async function start(): Promise<void> {
  void fixture.componentInstance.login.runner.start("provider", "models.authLogin");
  await vi.waitFor(async () => {
    await settle();
    expect(document.querySelector("app-text-step")).not.toBeNull();
  });
}

describe("WizardLogin", () => {
  beforeAll(delegateCarbonFocus);
  beforeEach(() => {
    dom = installDialogDom();
    request.mockReset();
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.autoDetectChanges();
  });
  afterEach(() => dom.restore());

  it("sends a secret once and shows the result, without keeping it", async () => {
    gateway([{ id: "key", type: "text", message: "Key", sensitive: true }], async () => ({}));
    expect(openModals()).toHaveLength(0);
    await start();
    typeInto(secret(), "synthetic-key");
    await settle();
    button("Submit").click();
    await vi.waitFor(async () => {
      await settle();
      expect(page()).toContain("Signed in");
    });
    const answers = request.mock.calls.filter(([, params]) =>
      JSON.stringify(params ?? null).includes("synthetic-key"),
    );
    expect(answers.map(([method]) => method)).toEqual(["wizard.next"]);
    expect(fixture.componentInstance.login.viewProps().value).toBeFalsy();
    button("Close").click();
    await settle();
    expect(openModals()).toHaveLength(0);
  });

  it("gives the focus back to the button that is turned off during the sign-in", async () => {
    gateway([{ id: "account", type: "text", message: "Account" }], async () => ({
      status: "cancelled",
    }));
    const opener = document.querySelector<HTMLButtonElement>("#opener")!;
    opener.focus();
    const started = fixture.componentInstance.login.runner.start("provider", "models.authLogin");
    // A browser takes the focus from a button that is turned off. jsdom leaves it there.
    fixture.detectChanges();
    expect(opener.disabled).toBe(true);
    opener.blur();
    await vi.waitFor(async () => {
      await settle();
      expect(field()).not.toBeNull();
    });
    button("Cancel").click();
    await started;
    await vi.waitFor(async () => {
      await settle();
      expect(openModals()).toHaveLength(0);
    });
    expect(document.activeElement).toBe(opener);
  });

  it("keeps the draft when a cancel fails, and closes when it works", async () => {
    const first = Promise.withResolvers<unknown>();
    const cancel = vi
      .fn<() => Promise<unknown>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ status: "cancelled" });
    gateway([{ id: "account", type: "text", message: "Account" }], cancel);
    await start();
    const input = field();
    typeInto(input, "retained draft");
    await settle();
    button("Cancel").click();
    button("Cancel").click();
    expect(cancel).toHaveBeenCalledOnce();
    first.reject(new Error("Cancellation response lost"));
    await vi.waitFor(async () => {
      await settle();
      expect(page()).toContain("Cancellation response lost");
    });
    expect(field()).toBe(input);
    expect(input.value).toBe("retained draft");
    button("Cancel").click();
    await vi.waitFor(async () => {
      await settle();
      expect(openModals()).toHaveLength(0);
    });
  });
});
