import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginInstallRequest } from "@ui/lib/plugins/index.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import type { PluginRowMessage } from "../state/plugin-row-message";
import { PluginCompatibilityNotices, PluginRowMessageView } from "./plugin-row-message";

prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));
afterEach(() => TestBed.resetTestingModule());

const request: PluginInstallRequest = { source: "clawhub", packageName: "fixture" };
const warned: PluginRowMessage = {
  kind: "warning",
  text: "ClawScan found issues to review.",
  installPolicyWarning: {
    request,
    details: {
      installPolicyCode: "install_policy_warning_acknowledgement_required",
      targetName: "fixture",
      targetType: "plugin",
      requestMode: "install",
      reason: "ClawScan found issues to review.",
      findings: [
        {
          ruleId: "semgrep-finding",
          severity: "warn",
          message: "Semgrep found a risky command.",
          file: "index.ts",
          line: 12,
        },
      ],
    },
  },
};

async function mount(message: PluginRowMessage | undefined, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(PluginRowMessageView);
  const continueInstall = vi.fn();
  fixture.componentInstance.continueInstall.subscribe(continueInstall);
  const set = async (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await set({ message, ...inputs });
  const root = fixture.nativeElement as HTMLElement;
  return {
    root,
    set,
    continueInstall,
    proceed: () => root.querySelector<HTMLElement>("cds-button"),
  };
}

it("interrupts only for failures and for what needs a decision", async () => {
  const roles = [];
  for (const message of [
    { kind: "error", text: "Failed" },
    { kind: "warning", text: "Careful" },
    { kind: "info", text: "Saved" },
    warned,
  ] satisfies PluginRowMessage[]) {
    roles.push((await mount(message)).root.querySelector("app-inline-alert")?.getAttribute("role"));
  }
  expect(roles).toEqual(["alert", "status", "status", "alert"]);
  expect((await mount(undefined)).root.textContent).toBe("");
});

it("shows the findings of the policy and installs only after they were accepted", async () => {
  const { root, set, continueInstall, proceed } = await mount(warned);
  expect(root.textContent).toContain("Semgrep found a risky command.");
  expect(root.querySelector("details")?.textContent).toContain("index.ts:12");
  expect(proceed()).toBeNull();
  await set({ canContinue: true, busy: true });
  proceed()?.click();
  expect(continueInstall).not.toHaveBeenCalled();
  await set({ busy: false });
  proceed()?.click();
  expect(continueInstall).toHaveBeenCalledExactlyOnceWith({
    ...request,
    acknowledgeInstallPolicyWarning: true,
  });
});

it("says until when an old interface works, and which one replaces it", async () => {
  const fixture = TestBed.createComponent(PluginCompatibilityNotices);
  fixture.componentRef.setInput("notices", [
    {
      code: "deprecated-sdk-api",
      severity: "info",
      message: "Uses older OpenClaw APIs.",
      migrationGuideUrl: "https://docs.openclaw.ai/plugins/sdk-migration",
      removalDate: "2026-09-01",
      apis: [{ displayName: "oldApi", replacement: "Use newApi." }],
    },
  ]);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.textContent).toContain("Sep 1, 2026");
  expect(root.textContent).not.toContain("oldApi");
  expect(root.querySelector("a, cds-link")?.getAttribute("href")).toBe(
    "https://docs.openclaw.ai/plugins/sdk-migration",
  );
  fixture.componentRef.setInput("showApis", true);
  await fixture.whenStable();
  expect(root.querySelector("dl")?.textContent).toContain("oldApi");
});
