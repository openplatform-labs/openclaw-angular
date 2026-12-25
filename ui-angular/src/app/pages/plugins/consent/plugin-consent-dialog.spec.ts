import { TestBed } from "@angular/core/testing";
import { buildCapabilityConsentErrorDetails } from "@ui/../../packages/gateway-protocol/src/capability-consent-error-details.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom, press } from "../../../shared/dialogs/testing/dialog-dom";
import type { PluginConsentState } from "../state/consent-state";
import { createInspectResult } from "../state/testing/plugin-fixtures";
import { PluginConsentDialog } from "./plugin-consent-dialog";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});
afterEach(() => dom.restore());

function consentFor(
  pluginId: string,
  fallback: PluginConsentState["fallback"],
  details?: PluginConsentState["details"],
): PluginConsentState {
  return {
    intent: { kind: "enable", pluginId, rowKey: `plugin:${pluginId}` },
    pluginId,
    fallback,
    ...(details ? { details } : {}),
  };
}
const workboard = consentFor("workboard", { name: "Workboard" });

/** The texts of an element, apart from each other as they are on the screen. */
function plain(element: Element | null | undefined): string {
  const texts: string[] = [];
  if (element) {
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      texts.push(nodes.currentNode.textContent?.trim() ?? "");
    }
  }
  return texts.filter(Boolean).join(" ").replace(/\s+/gu, " ");
}

async function mount(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(PluginConsentDialog);
  document.body.append(fixture.nativeElement as HTMLElement);
  const actions = { accept: vi.fn(), dismiss: vi.fn(), retry: vi.fn() };
  for (const name of Object.keys(actions) as (keyof typeof actions)[]) {
    fixture.componentInstance[name].subscribe(actions[name]);
  }
  const set = async (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await dom.completeFrames();
  };
  await set({
    consent: workboard,
    inspection: createInspectResult(),
    canMutate: true,
    ...inputs,
  });
  const dialog = document.querySelector<HTMLElement>('[data-plugin-consent="enable"]')!;
  return {
    ...actions,
    dialog,
    set,
    text: () => plain(dialog),
    confirm: () => dialog.querySelector<HTMLButtonElement>("button.confirm")!,
  };
}

describe("what the dialog shows before a plugin runs", () => {
  it.each([
    {
      source: {
        kind: "clawhub",
        packageName: "@openclaw/calendar-plus",
        integrity: "sha256-0123456789abcdefghijklmnop",
        integrityKind: "ssri",
      },
      summary: "Global · ClawHub · @openclaw/calendar-plus",
      provenance: ["Integrity: sha256-0123456789abc…"],
    },
    {
      source: {
        kind: "git",
        spec: "https://***:***@example.com/calendar.git?token=***#main",
        packageName: "@openclaw/calendar-plus",
        integrity: "0123456789abcdef0123456789abcdef01234567",
        integrityKind: "git-commit",
      },
      summary: "Global · Git · @openclaw/calendar-plus",
      provenance: [
        "https://***:***@example.com/calendar.git?token=***#main",
        "Commit: 0123456789abcdef0123…",
      ],
    },
  ] as const)(
    "lists capabilities, grants, origin and trust ($source.kind)",
    async ({ source, summary, provenance }) => {
      const { accept, confirm, dialog, text } = await mount({
        consent: consentFor("calendar-runtime", { name: "Calendar Plus", version: "2.0.0" }),
        inspection: createInspectResult({
          plugin: {
            id: "calendar-runtime",
            name: "Calendar Plus",
            version: "2.0.0",
            origin: "global",
            installed: true,
            enabled: false,
          },
          source,
          declared: {
            channels: ["calendar-channel"],
            providers: ["calendar-provider"],
            tools: ["calendar_create"],
            contracts: ["gatewayMethodDispatch: calendar.dispatch"],
            hooks: ["before_prompt_build"],
            mcpServers: ["calendar-mcp"],
            cliCommands: ["calendar"],
            cliBackends: ["calendar-cli"],
            skills: ["schedule"],
            dangerousConfigFlags: ["calendar.allowShell"],
          },
          grants: {
            hooks: {
              allowPromptInjection: { effective: false, configured: false },
              allowConversationAccess: { effective: false },
            },
            llm: { allowedModels: ["model-a", "model-b"] },
            subagent: { allowModelOverride: true },
          },
          trust: {
            disposition: "review-required",
            reasons: ["Requests an elevated permission"],
            checkedAt: "2026-08-25",
          },
        }),
      });
      const header = dialog.querySelector("header");
      expect(plain(header?.querySelector("h2"))).toBe("Calendar Plus");
      expect(plain(header?.querySelector(".version"))).toBe("v2.0.0");
      expect(plain(header?.querySelector("p"))).toBe(summary);
      expect([...dialog.querySelectorAll(".provenance > span")].map(plain)).toEqual(provenance);
      expect(text().split("@openclaw/calendar-plus")).toHaveLength(2);
      for (const value of [
        "Review required",
        "Requests an elevated permission",
        "Scanned 2026-08-25",
        "calendar-channel",
        "calendar-provider",
        "calendar_create",
        "Contracts gatewayMethodDispatch: calendar.dispatch",
        "before_prompt_build",
        "calendar-mcp",
        "calendar-cli",
        "schedule",
        "Dangerous config flags calendar.allowShell",
        "Modify prompts",
        "Allows this plugin to add or change the context and instructions sent to the model, which can influence its responses. Only allow this for plugins you trust.",
        "Blocked (set in config)",
        "Conversation access Off (default)",
        "Off by default for external plugins.",
        "Allowed models: model-a, model-b",
        "Subagent model overrides Model override: Allowed",
        "Enable Calendar Plus",
      ]) {
        expect(text()).toContain(value);
      }
      expect(dialog.querySelector(".provenance [title]")?.getAttribute("title")).toBe(
        source.integrity,
      );
      confirm().click();
      expect(accept).toHaveBeenCalledOnce();
    },
  );

  it("explains an empty manifest", async () => {
    const { text } = await mount();
    expect(text()).toContain("No channels, providers, or tools declared in the manifest.");
    expect(text()).toContain(
      "Code plugins may register hooks at runtime; their hook names are not declared in the manifest.",
    );
    expect(text()).toContain("Your grants");
    expect(text()).toContain("Enable Workboard");
    expect(text()).not.toContain("What changed");
  });

  it("puts what is new since the last acceptance first", async () => {
    const reviewToken = "a".repeat(64);
    const added = {
      tools: ["workboard_review"],
      contracts: ["gatewayMethodDispatch: workboard.dispatch"],
      providers: ["workboard-provider"],
      dangerousConfigFlags: ["workboard.allowShell"],
    };
    const { dialog, text } = await mount({
      consent: consentFor(
        "workboard",
        { name: "Workboard" },
        buildCapabilityConsentErrorDetails({
          pluginId: "workboard",
          reviewToken,
          widened: added,
          acceptedAt: "2026-08-20T14:03:00Z",
        }),
      ),
      inspection: createInspectResult({
        reviewToken,
        declared: { ...createInspectResult().declared, ...added },
      }),
    });
    for (const value of [
      "What changed",
      "New since your last acceptance",
      "2026-08-20T14:03:00Z",
      "Tools workboard_review",
      "Contracts gatewayMethodDispatch: workboard.dispatch",
      "Model providers workboard-provider",
      "Dangerous config flags workboard.allowShell",
    ]) {
      expect(text()).toContain(value);
    }
    expect(text().indexOf("What changed")).toBeLessThan(text().indexOf("Declared capabilities"));
    expect(dialog.querySelectorAll(".value.warning")).toHaveLength(5);
  });
});

describe("accepting", () => {
  it("is not possible before the files were read", async () => {
    const view = await mount({
      consent: consentFor("community", { name: "Community Calendar", official: false }),
      inspection: null,
    });
    expect(view.text()).toContain("Community Calendar");
    expect(view.text()).toContain(
      "Capability details must be available before you can approve this plugin.",
    );
    expect(view.confirm().disabled).toBe(true);

    await view.set({ loading: true });
    expect(view.dialog.querySelector(".oc-dialog__body")?.getAttribute("aria-busy")).toBe("true");
    expect(view.confirm().disabled).toBe(true);

    await view.set({ loading: false, error: "Inspection unavailable" });
    expect(plain(view.dialog.querySelector('[role="alert"]'))).toContain("Inspection unavailable");
    expect(view.confirm().disabled).toBe(true);
    view.dialog.querySelector<HTMLElement>('[role="alert"] :is(button, cds-button)')?.click();
    expect(view.retry).toHaveBeenCalledOnce();
  });

  it("is not possible while another change runs", async () => {
    const view = await mount({ busy: true });
    expect(view.confirm().disabled).toBe(true);
    expect(plain(view.confirm())).toBe("Working…");
  });

  it("keeps the button reachable and says why it is blocked", async () => {
    const view = await mount({ canMutate: false, blockedReason: "Admin access required." });
    expect(view.confirm().disabled).toBe(false);
    expect(view.confirm().getAttribute("aria-disabled")).toBe("true");
    expect(view.confirm().getAttribute("aria-description")).toBe("Admin access required.");
    view.confirm().focus();
    expect(document.activeElement).toBe(view.confirm());
    view.confirm().click();
    expect(view.accept).not.toHaveBeenCalled();
  });

  it("closes with Escape, the cross and Cancel", async () => {
    const view = await mount();
    press("Escape", document.querySelector("dialog")!);
    expect(view.dismiss).toHaveBeenCalledOnce();
    view.dialog.querySelector<HTMLElement>('button[aria-label="Close"]')!.click();
    expect(view.dismiss).toHaveBeenCalledTimes(2);
    const cancel = [...view.dialog.querySelectorAll("button")].find(
      (candidate) => plain(candidate) === "Cancel",
    );
    cancel!.click();
    expect(view.dismiss).toHaveBeenCalledTimes(3);
    expect(view.accept).not.toHaveBeenCalled();
  });
});
