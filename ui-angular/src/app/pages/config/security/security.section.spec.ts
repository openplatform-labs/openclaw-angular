import type { ComponentRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { extractQuickSettingsSecurity } from "@ui/pages/config/security-model.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { onTestFinished } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import type { PartialContext } from "../shell/testing/config-page-fixture";
import { renderConfigSection } from "../shell/testing/config-section-fixture";
import { type SecurityFacts, SecurityRows } from "./security-rows";
import { SecuritySection } from "./security.section";
import {
  choose,
  controlText,
  descriptionOf,
  flip,
  optionsOf,
  press,
  rowTitled,
  selectIn,
  switchIn,
} from "./testing/settings-rows";

const CONFIGURED = "As configured. A startup flag can override this.";

function renderRows(security: Partial<SecurityFacts> = {}, busy = false) {
  prepareJsdomForCarbon();
  const fixture = TestBed.createComponent(SecurityRows);
  const component: ComponentRef<SecurityRows> = fixture.componentRef;
  component.setInput("security", {
    gatewayAuth: "token",
    gatewayAuthReported: false,
    networkAccess: { kind: "loopback" },
    execPolicy: "allowlist",
    browserEnabled: true,
    toolProfile: "coding",
    ...security,
  } satisfies SecurityFacts);
  component.setInput("busy", busy);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  flush();
  return { element, rows: component.instance };
}

const statusKind = (row: Element) =>
  row.querySelector<HTMLElement>(".settings-status")?.dataset["kind"] ?? null;

describe("SecurityRows", () => {
  it("describes all reviewer outcomes for the resolved Auto command policy", () => {
    const security = extractQuickSettingsSecurity(
      { tools: { exec: { mode: "auto" } } },
      { execApprovalDefaults: { security: "full", ask: "off" } },
    );
    const row = rowTitled(renderRows(security).element, "Gateway command defaults");
    expect(controlText(row)).toBe("Auto");
    expect(descriptionOf(row)).toBe(
      "A reviewer may allow or deny commands outside the allowlist, or ask for your approval.",
    );
  });

  it("locks settings while config is busy but keeps every way out", () => {
    const { element, rows } = renderRows({}, true);
    const written = vi.fn();
    rows.toolProfileChange.subscribe(written);
    expect(switchIn(rowTitled(element, "Browser tools")).disabled).toBe(true);
    expect(selectIn(rowTitled(element, "Available tools")).disabled).toBe(true);
    choose(rowTitled(element, "Available tools"), "full");
    expect(written).not.toHaveBeenCalled();
    for (const title of ["Gateway command defaults", "Devices"]) {
      expect(rowTitled(element, title).matches("button:not(:disabled)")).toBe(true);
    }
  });

  it.each([
    ["none", "None", false, "warn"],
    ["none", "None", true, "warn"],
    ["token", "Token", false, null],
    ["token", "Token", true, "ok"],
    ["password", "Password", false, null],
    ["password", "Password", true, "ok"],
    ["trusted-proxy", "Trusted proxy", false, null],
    ["trusted-proxy", "Trusted proxy", true, "ok"],
    ["unknown", "Unknown", false, null],
    ["hand-edited", "hand-edited", false, null],
  ])("shows %s auth as %s, reported: %s", (gatewayAuth, label, gatewayAuthReported, kind) => {
    const { element } = renderRows({ gatewayAuth, gatewayAuthReported });
    const row = rowTitled(element, "Gateway authentication");
    expect(controlText(row)).toBe(label);
    expect(statusKind(row)).toBe(kind);
  });

  it.each([
    [{ kind: "default" }, "token", "Default", CONFIGURED, null],
    [{ kind: "default" }, "none", "Default", CONFIGURED, null],
    [{ kind: "loopback" }, "token", "Loopback", CONFIGURED, null],
    [{ kind: "loopback" }, "none", "Loopback", CONFIGURED, null],
    [{ kind: "lan" }, "token", "LAN", CONFIGURED, null],
    [{ kind: "lan" }, "none", "LAN", CONFIGURED, "warn"],
    [{ kind: "serve" }, "token", "Tailscale Serve", CONFIGURED, null],
    [{ kind: "funnel" }, "password", "Tailscale Funnel", CONFIGURED, "warn"],
    [
      { kind: "custom", host: "gw.example.test" },
      "token",
      "Custom address",
      "gw.example.test, as configured. A startup flag can override this.",
      null,
    ],
    [
      { kind: "via", host: "gw.example.test" },
      "token",
      "Remote",
      "Reached through gw.example.test.",
      null,
    ],
    [{ kind: "unknown" }, "none", "Unknown", "", null],
    [{ kind: "reportedLoopback" }, "token", "This computer only", "", "ok"],
    [{ kind: "reportedLoopback" }, "none", "This computer only", "", "ok"],
    [{ kind: "reportedAllInterfaces" }, "token", "All interfaces", "", null],
    [{ kind: "reportedAllInterfaces" }, "none", "All interfaces", "", "warn"],
    [
      { kind: "reportedTailnet", host: "100.64.0.1" },
      "token",
      "Tailnet",
      "Listening on 100.64.0.1.",
      "ok",
    ],
    [
      { kind: "reportedHost", host: "192.0.2.10" },
      "token",
      "Custom address",
      "Listening on 192.0.2.10.",
      null,
    ],
    [{ kind: "reportedServe" }, "token", "Tailnet", "Through Tailscale Serve.", "ok"],
    [{ kind: "reportedServe" }, "none", "Tailnet", "Through Tailscale Serve.", "warn"],
    [
      { kind: "reportedFunnel" },
      "password",
      "Public internet",
      "Through Tailscale Funnel.",
      "warn",
    ],
  ] as const)(
    "shows network access %j with %s auth",
    (networkAccess, gatewayAuth, label, detail, kind) => {
      const { element } = renderRows({ networkAccess, gatewayAuth });
      const row = rowTitled(element, "Network access");
      expect(controlText(row)).toBe(label);
      expect(descriptionOf(row)).toBe(detail);
      expect(statusKind(row)).toBe(kind);
    },
  );

  it.each([
    [{}, "Default"],
    [{ bind: "loopback" }, "Loopback"],
  ])("never vouches for a flag-bound Gateway with config %j over loopback", (gateway, label) => {
    const { networkAccess } = extractQuickSettingsSecurity(
      { gateway },
      { connectedHost: "127.0.0.1" },
    );
    const row = rowTitled(renderRows({ networkAccess }).element, "Network access");
    expect(statusKind(row)).toBeNull();
    expect(controlText(row)).toBe(label);
    expect(descriptionOf(row)).toBe(CONFIGURED);
  });

  it("offers every profile, with the unset state as a real choice", () => {
    const { element, rows } = renderRows({ toolProfile: "" });
    const written = vi.fn();
    rows.toolProfileChange.subscribe(written);
    const row = rowTitled(element, "Available tools");
    expect(optionsOf(row)).toEqual([
      { value: "", label: "Default", selected: true },
      { value: "minimal", label: "Minimal", selected: false },
      { value: "coding", label: "Coding", selected: false },
      { value: "messaging", label: "Messaging", selected: false },
      { value: "full", label: "Full", selected: false },
    ]);
    expect(row.textContent).toContain("Core tools, without optional plugin tools.");
    choose(row, "full");
    expect(written.mock.calls).toEqual([["full"]]);
  });

  it("describes every profile the same way, so none reads as the recommended one", () => {
    for (const toolProfile of ["", "minimal", "coding", "messaging", "full", "site-policy"]) {
      const row = rowTitled(renderRows({ toolProfile }).element, "Available tools");
      expect(descriptionOf(row)).toBeTruthy();
      expect(row.textContent).not.toMatch(/choose|recommended/i);
    }
  });

  it("keeps a hand-edited profile selectable", () => {
    const row = rowTitled(renderRows({ toolProfile: "site-policy" }).element, "Available tools");
    expect(optionsOf(row).at(-1)).toEqual({
      value: "site-policy",
      label: "site-policy",
      selected: true,
    });
  });

  it.each([
    ["Gateway authentication", "infrastructure"],
    ["Network access", "infrastructure"],
    ["Devices", "devices"],
    ["Gateway command defaults", "devices"],
    ["Approvals", "approvals"],
  ])("opens the owner of %s", (title, page) => {
    const { element, rows } = renderRows();
    const open = vi.fn();
    rows.openPage.subscribe(open);
    press(rowTitled(element, title));
    expect(open.mock.calls).toEqual([[page]]);
  });

  it.each([
    [
      "full",
      "Full",
      "No routine approval prompts. Additional security checks can still require approval.",
    ],
    ["deny", "Deny", "Commands are blocked by default."],
  ])(
    "identifies %s as Gateway defaults rather than every agent's permissions",
    (security, label, description) => {
      const policy = extractQuickSettingsSecurity(
        { tools: { exec: { mode: "full", strictInlineEval: true } } },
        { execApprovalDefaults: { security, ask: "off" } },
      );
      const row = rowTitled(renderRows(policy).element, "Gateway command defaults");
      expect(controlText(row)).toBe(label);
      expect(descriptionOf(row)).toBe(description);
    },
  );
});

type Options = {
  readonly gateway?: PartialContext["gateway"];
  readonly config?: Record<string, unknown>;
  readonly schema?: object;
};

function renderSection({ gateway, config = {}, schema = {} }: Options = {}) {
  const patchForm = vi.fn();
  const removeFormValue = vi.fn();
  const navigate = vi.fn();
  const rendered = renderConfigSection(SecuritySection, {
    pageId: "security",
    context: {
      gateway: gateway ?? { snapshot: { phase: "offline", client: null, hello: null } },
      navigate,
      runtimeConfig: {
        canSet: true,
        patchForm,
        removeFormValue,
        state: {
          connected: true,
          configSnapshot: { config, runtimeConfig: config, hash: "synthetic" },
          configSchema: schema,
          configForm: config,
          configFormOriginal: config,
        },
      },
    },
  });
  return { ...rendered, patchForm, removeFormValue, navigate };
}

function connectedGateway(request: ReturnType<typeof vi.fn>, scope = "operator.admin") {
  return createApplicationGateway(
    createApplicationGatewaySnapshot({
      phase: "connected",
      client: { request } as unknown as GatewayBrowserClient,
      hello: {
        type: "hello-ok",
        protocol: 4,
        auth: { role: "operator", scopes: [scope] },
        features: { methods: ["exec.approvals.get"] },
        snapshot: { authMode: "token", bindHost: "127.0.0.1", tailscaleMode: "off" },
      } as never,
    }),
  );
}

describe("SecuritySection", () => {
  it("writes the browser switch and the profile, and removes them for the default", () => {
    const { element, patchForm, removeFormValue, navigate } = renderSection({
      gateway: connectedGateway(vi.fn(async () => ({}))).gateway,
      config: { tools: { profile: "coding" } },
    });
    flip(switchIn(rowTitled(element, "Browser tools")));
    expect(patchForm).toHaveBeenLastCalledWith(["browser", "enabled"], false);
    choose(rowTitled(element, "Available tools"), "minimal");
    expect(patchForm).toHaveBeenLastCalledWith(["tools", "profile"], "minimal");
    choose(rowTitled(element, "Available tools"), "");
    expect(removeFormValue).toHaveBeenLastCalledWith(["tools", "profile"]);
    press(rowTitled(element, "Approvals"));
    expect(navigate).toHaveBeenCalledWith("approvals");
  });

  it("removes the browser setting when it is switched on again", () => {
    const { element, removeFormValue } = renderSection({
      gateway: connectedGateway(vi.fn(async () => ({}))).gateway,
      config: { browser: { enabled: false } },
    });
    flip(switchIn(rowTitled(element, "Browser tools")));
    expect(removeFormValue).toHaveBeenCalledWith(["browser", "enabled"]);
  });

  it("gives the sections of the editor its titles and switch summaries", async () => {
    const group = {
      type: "object",
      properties: { enabled: { type: "boolean" }, note: { type: "string" } },
    };
    const { element, fixture } = renderSection({
      config: {
        approvals: { exec: { enabled: true }, plugin: {} },
        security: { installPolicy: { enabled: true }, audit: { enabled: true } },
      },
      schema: {
        type: "object",
        properties: {
          approvals: { type: "object", properties: { exec: group, plugin: group } },
          security: { type: "object", properties: { installPolicy: group, audit: group } },
        },
      },
    });
    await fixture.whenStable();
    await waitForSettled(() => expect(element.textContent).toContain("Approval forwarding"));
    expect(element.textContent).toContain("Policies");
    expect(element.querySelector(".security-page app-config-editor")).not.toBeNull();
    const summary = (path: string) => {
      const row = element.querySelector(`[id="${path}"]`);
      return row && controlText(row);
    };
    await waitForSettled(() => expect(summary("security.audit")).toBe(""));
    expect(summary("approvals.exec")).toBe("Enabled");
    expect(summary("approvals.plugin")).toBe("Disabled");
    expect(summary("security.installPolicy")).toBe("Enabled");
  });

  it.each(["operator.admin", "operator.read"])(
    "does not invent host policy when the approval read is unavailable to %s",
    async (scope) => {
      const request = vi.fn().mockRejectedValue(new Error("Host policy unavailable"));
      const { element } = renderSection({ gateway: connectedGateway(request, scope).gateway });
      await waitForSettled(() => {
        const row = rowTitled(element, "Gateway command defaults");
        expect(controlText(row)).toBe("Unknown");
        expect(descriptionOf(row)).toBe("");
      });
      expect(request).toHaveBeenCalledTimes(scope === "operator.admin" ? 1 : 0);
    },
  );

  it("retires host policy reads across reconnects of the same client", async () => {
    const oldRead = createDeferred<unknown>();
    const currentRead = createDeferred<unknown>();
    const request = vi
      .fn()
      .mockReturnValueOnce(oldRead.promise)
      .mockReturnValueOnce(currentRead.promise);
    const live = connectedGateway(request);
    const { element } = renderSection({ gateway: live.gateway });
    const policy = () => controlText(rowTitled(element, "Gateway command defaults"));
    await waitForSettled(() => expect(request).toHaveBeenCalledTimes(1));
    const network = rowTitled(element, "Network access");
    expect(controlText(network)).toBe("Remote");
    expect(descriptionOf(network)).toBe("Reached through gateway.example.test.");
    live.publish({ ...live.gateway.snapshot, phase: "reconnecting" });
    live.publish({ ...live.gateway.snapshot, phase: "connected" });
    await waitForSettled(() => expect(request).toHaveBeenCalledTimes(2));
    currentRead.resolve({ resolvedDefaults: { security: "deny", ask: "off" } });
    await waitForSettled(() => expect(policy()).toBe("Deny"));
    oldRead.resolve({ resolvedDefaults: { security: "full", ask: "off" } });
    await oldRead.promise;
    flush();
    expect(policy()).toBe("Deny");
  });
});
