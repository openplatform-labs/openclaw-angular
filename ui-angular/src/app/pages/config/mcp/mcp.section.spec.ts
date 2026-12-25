import { inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { renderConfigSection } from "../shell/testing/config-section-fixture";
import { flip, found, rowTitled, switchIn, textOf } from "../security/testing/settings-rows";
import { McpSection } from "./mcp.section";

function render(address?: string) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_RUNTIME, useFactory: () => inject(APPLICATION_CONTEXT) }],
  });
  const config = { mcp: { servers: { docs: { command: "npx" } }, sessionIdleTtlMs: 5 } };
  const patchForm = vi.fn();
  const server = { type: "object", properties: { cwd: { type: "string" } } };
  const rendered = renderConfigSection(McpSection, {
    pageId: "mcp",
    address,
    context: {
      gateway: {
        snapshot: {
          phase: "connected",
          client: { request: async () => ({ servers: [] }) },
          hello: { auth: { role: "operator", scopes: ["operator.admin"] } },
        },
      },
      agentSelection: { state: { selectedId: "main" }, subscribe: () => () => undefined },
      runtimeConfig: {
        canSet: true,
        patchForm,
        state: {
          connected: true,
          configSnapshot: { config, sourceConfig: config, hash: "synthetic" },
          configSchema: {
            type: "object",
            properties: {
              mcp: {
                type: "object",
                properties: {
                  sessionIdleTtlMs: { type: "number" },
                  servers: { type: "object", additionalProperties: server },
                },
              },
            },
          },
          configForm: config,
          configFormOriginal: config,
        },
      },
    },
  });
  return { ...rendered, patchForm };
}

describe("McpSection", () => {
  it("leads with the server list and keeps reference commands on demand", async () => {
    const { element, fixture } = render();
    await fixture.whenStable();
    expect(element.querySelector(".mcp-page > .settings-page > *")?.localName).toBe(
      "openclaw-mcp-servers-card",
    );
    expect(element.querySelector("app-config-editor")).not.toBeNull();
    const commands = found(
      element.querySelector<HTMLDetailsElement>(".mcp-page__commands details"),
      "commands",
    );
    expect(commands.open).toBe(false);
    expect(commands.textContent).toContain("openclaw mcp doctor --probe");
    expect(commands.querySelectorAll("app-copy-button")).toHaveLength(3);
  });

  it("has the switch for apps above the shared settings, and no save button", async () => {
    const { element, patchForm } = render();
    const apps = await waitForSettled(() =>
      found(element.querySelector('[id="mcp.apps.enabled"]'), "apps"),
    );
    const labels = [...element.querySelectorAll("button, cds-button")].map(textOf);
    expect(labels).not.toContain("Save");
    flip(switchIn(apps));
    expect(patchForm).toHaveBeenCalledWith(["mcp", "apps", "enabled"], expect.any(Boolean));
  });

  it("opens the server that the address points to, with its settings", async () => {
    const { element, fixture } = render("#mcp.servers.docs.command");
    await fixture.whenStable();
    expect(element.querySelector(".mcp-server-row--open")?.getAttribute("data-mcp-name")).toBe(
      "docs",
    );
    expect(rowTitled(element, "Command").id).toBe("mcp.servers.docs.command");
  });
});
