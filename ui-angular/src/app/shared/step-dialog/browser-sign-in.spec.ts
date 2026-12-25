import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { BrowserSignIn } from "./browser-sign-in";
import type { WizardStep } from "./step-context";

prepareJsdomForCarbon();

@Component({
  imports: [BrowserSignIn],
  template: `
    <app-browser-sign-in
      [step]="step()"
      [browserHandoff]="handoff()"
      [waiting]="waiting()"
      [brandId]="brandId()"
      [providerLabel]="provider()"
      [icon]="own() ? picture : undefined"
    />
    <ng-template #picture><i id="picture"></i></ng-template>
  `,
})
class Host {
  readonly step = signal<WizardStep | undefined>(REDIRECT);
  readonly handoff = signal(false);
  readonly waiting = signal(true);
  readonly brandId = signal<string | undefined>(undefined);
  readonly provider = signal<string | undefined>("Linear");
  readonly own = signal(false);
}

const REDIRECT: WizardStep = {
  id: "oauth",
  type: "progress",
  executor: "gateway",
  externalUrl: "https://example.test/authorize",
};
const device = (expiresInMinutes?: number): WizardStep => ({
  ...REDIRECT,
  id: "device",
  deviceCode: { code: "WDJB-MJHT", expiresInMinutes },
});
const MINUTE = 60_000;

let fixture: ComponentFixture<Host>;
const find = <T extends HTMLElement>(selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
const text = (selector: string) => find(selector)?.textContent.replace(/\s+/gu, " ").trim();
const kind = () => find("a")!.dataset["kind"];

function show(inputs: Partial<Record<keyof Host, unknown>>): void {
  for (const [name, value] of Object.entries(inputs)) {
    (fixture.componentInstance[name as keyof Host] as { set(value: unknown): void }).set(value);
  }
  TestBed.tick();
}

function pass(ms: number): void {
  vi.advanceTimersByTime(ms);
  TestBed.tick();
}

describe("BrowserSignIn", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement as HTMLElement);
    TestBed.tick();
  });
  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it("waits quietly, and offers another try after a while", () => {
    expect(text("h2")).toBe("Continue in your browser");
    expect(text(".lead")).toBe(
      "Linear is open in a new tab. Approve access there. This window updates by itself.",
    );
    expect(text('.sr-only[role="status"]')).toBe("Waiting for Linear…");
    expect([text("a"), find<HTMLAnchorElement>("a")!.href, kind()]).toEqual([
      "Reopen browser tab",
      REDIRECT.externalUrl,
      "tertiary",
    ]);
    expect(find("app-copy-text button")!.getAttribute("aria-label")).toBe("Copy sign-in link");
    expect(find("app-sign-in-badge app-spinner")).not.toBeNull();

    const link = find("a");
    pass(44_000);
    expect(find("app-inline-alert")).toBeNull();
    pass(1_000);
    expect(text("app-inline-alert")).toContain(
      "OpenClaw is still waiting for sign-in to finish. If you haven’t approved access, select Try again to reopen the sign-in page.",
    );
    expect([find("a"), text("a"), kind()]).toEqual([link, "Try again", "primary"]);
  });

  it("shows how long a code is valid only near the end, and then takes it away", () => {
    show({ step: device(7), provider: "GitHub" });
    expect(text("h2")).toBe("Enter this code in your browser");
    expect(text(".lead")).toBe(
      "GitHub is open in a new tab. Make sure it shows the same code before you approve.",
    );
    expect(text("code")).toBe("WDJB-MJHT");
    expect(text(".expiry")).toBe("");
    pass(3 * MINUTE);
    expect(text(".expiry")).toBe("Expires in 4 minutes");
    // The same step again must not start the time anew.
    show({ step: { ...device(7), progressMessage: "Verifying access…" } });
    expect(text('.sr-only[role="status"]')).toBe("Verifying access…");
    pass(3 * MINUTE);
    expect(text(".expiry")).toMatch(/^Expires in (?:less than )?(?:a|1) minute$/u);
    pass(MINUTE);
    expect([find("code"), find("a"), find("app-spinner")]).toEqual([null, null, null]);
    expect(text('[role="alert"]')).toContain(
      "The sign-in timer ended. If you haven’t approved access, select Cancel sign-in and start again.",
    );
    show({ step: { ...device(10), id: "again" } });
    expect(text("code")).toBe("WDJB-MJHT");
    expect(find('[role="alert"]')).toBeNull();
  });

  it("says why the provider refused, and offers the page again", () => {
    const progressMessage = "Sign-in was not allowed.";
    show({ step: { ...REDIRECT, progressMessage, reason: "consent_denied" } });
    expect(text('[role="alert"]')).toBe(progressMessage);
    expect(kind()).toBe("primary");
    pass(MINUTE);
    expect(text('[role="alert"]')).toBe(progressMessage);
    expect(text("a")).toBe("Reopen browser tab");
  });

  it("keeps the place of the link until the gateway knows the address", () => {
    show({ step: undefined, handoff: true });
    const link = find("a")!;
    expect([link.hasAttribute("href"), link.getAttribute("aria-disabled"), text("a")]).toEqual([
      false,
      "true",
      "Open sign-in page",
    ]);
    expect(find("app-copy-text")).toBeNull();
    // It cannot be slow before there is a page.
    pass(MINUTE);
    expect(find("app-inline-alert")).toBeNull();
    show({ step: REDIRECT });
    expect(find("a")).toBe(link);
    expect(link.hasAttribute("aria-disabled")).toBe(false);
    expect(link.hasAttribute("data-modal-primary-focus")).toBe(true);
    expect(find("app-copy-text")).not.toBeNull();
  });

  it("shows whose sign-in it is", () => {
    const letter = () => text("app-provider-fallback-icon");
    expect(letter()).toBe("L");
    show({ brandId: "anthropic" });
    expect(find("[data-provider-icon]")!.dataset["providerIcon"]).toBe("claude");
    show({ brandId: "unknown-lab", provider: undefined });
    expect(letter()).toBe("U");
    show({ own: true });
    expect(find("app-sign-in-badge #picture")).not.toBeNull();
    show({ own: false, brandId: undefined, waiting: false });
    expect(letter()).toBe("?");
    expect(find("app-spinner")).toBeNull();
  });
});
