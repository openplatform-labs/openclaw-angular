import { Component, EnvironmentInjector, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { AgentIdentityResult, AgentsListResult } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { clickOn } from "../../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { installDialogDom, nativeDialog, press } from "../../dialogs/testing/dialog-dom";
import { createPluginComponents, provideContext } from "../testing/plugin-host";
import { registerPluginDashboard } from "./dashboard";
import { registerPluginEnvironment } from "./environment";

type Agents = AgentsListResult["agents"];

const picture = (text: string) => `data:image/png;base64,${btoa(text)}`;
const source = (root: ParentNode) => root.querySelector("img")?.getAttribute("src");

async function createApplication(
  agents: Agents,
  identity: (agentId: string) => AgentIdentityResult = (agentId) => ({
    agentId,
    name: "",
    avatar: "",
  }),
) {
  let roster: AgentsListResult = {
    defaultId: "writer",
    mainKey: "main",
    scope: "per-sender",
    agents,
  };
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    if (method === "agents.list") {
      return roster;
    }
    if (method === "agent.identity.get") {
      return identity((params as { agentId: string }).agentId);
    }
    throw new Error(`Unexpected request: ${method}`);
  });
  const { gateway } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
      hello: {
        type: "hello-ok",
        protocol: 1,
        auth: { role: "operator", scopes: ["operator.read", "operator.write"] },
      },
    }),
  );
  const capability = createAgentCapability(gateway);
  onTestFinished(() => capability.dispose());
  await capability.ensureList();
  const agentIdentity = createAgentIdentityCapability(gateway);
  const context = { gateway, agents: capability, agentIdentity } as unknown as ApplicationContext;
  return {
    context,
    request,
    agentIdentity,
    capability,
    setRoster: async (next: Partial<AgentsListResult>) => {
      roster = { ...roster, ...next };
      await capability.refreshList();
    },
  };
}

function countSubscriptions(owner: { subscribe(listener: () => void): () => void }) {
  const subscribe = owner.subscribe.bind(owner);
  let active = 0;
  vi.spyOn(owner, "subscribe").mockImplementation((listener) => {
    const stop = subscribe(listener);
    active += 1;
    return () => {
      active -= 1;
      stop();
    };
  });
  return () => active;
}

describe("host.components", () => {
  let dom: ReturnType<typeof installDialogDom>;
  beforeEach(() => {
    dom = installDialogDom();
  });
  afterEach(() => {
    dom.restore();
    vi.restoreAllMocks();
  });

  it.each([
    { agentId: "writer", inRoster: true, disposeVia: "handle" },
    { agentId: "", inRoster: false, disposeVia: "abort" },
  ])(
    "loads and updates the avatar for '$agentId', then disposes via $disposeVia",
    async ({ agentId, inRoster, disposeVia }) => {
      let avatar = picture("identity");
      const { context, request, agentIdentity } = await createApplication(
        inRoster
          ? [{ id: "writer", name: "Writer", identity: { avatarUrl: picture("roster") } }]
          : [],
        (id) => ({ agentId: id, name: "Writer", avatar }),
      );
      provideContext(context);
      const { components, container, lifetime, onError } = createPluginComponents(context);
      const handle = components.mountAgentAvatar(container, { agentId, label: "Writer" });
      await waitFor(() => expect(source(container)).toBe(avatar));

      avatar = picture("new");
      agentIdentity.invalidate(["writer"]);
      await waitFor(() => expect(source(container)).toBe(avatar));

      if (disposeVia === "abort") {
        lifetime.abort();
      } else {
        handle.dispose();
      }
      expect(container.childElementCount).toBe(0);
      const requests = request.mock.calls.length;
      agentIdentity.invalidate(["writer"]);
      await Promise.resolve();
      expect(request.mock.calls).toHaveLength(requests);
      expect(onError).not.toHaveBeenCalled();
    },
  );

  it("watches the application once for all avatars, and each application for itself", async () => {
    let revision = 1;
    const application = async (prefix: string) => {
      const avatar = (agentId: string) => picture(`${prefix}:${agentId}:${revision}`);
      const app = await createApplication([{ id: "writer" }, { id: "reader" }], (agentId) => ({
        agentId,
        name: "",
        avatar: avatar(agentId),
      }));
      return {
        ...app,
        avatar,
        agentLeases: countSubscriptions(app.capability),
        identityLeases: countSubscriptions(app.agentIdentity),
        ensure: vi.spyOn(app.agentIdentity, "ensure"),
      };
    };
    const first = await application("first");
    const second = await application("second");
    provideContext(first.context);
    registerPluginEnvironment(second.context, TestBed.inject(EnvironmentInjector));
    const factories = [first, first, second].map(({ context }) => createPluginComponents(context));
    const mounted = factories.flatMap(({ components, container: root }) =>
      ["", "writer", "writer"].map((agentId) => {
        const container = root.appendChild(document.createElement("div"));
        return {
          container,
          handle: components.mountAgentAvatar(container, { agentId, label: "" }),
        };
      }),
    );
    const shown = () => mounted.map(({ container }) => source(container));
    const expected = (own: string[], other = second.avatar("writer")) => [
      ...own.map((id) => first.avatar(id)),
      other,
      other,
      other,
    ];
    await waitFor(() => expect(shown()).toEqual(expected(Array(6).fill("writer"))));
    const leases = () => [first, second].map((app) => [app.agentLeases(), app.identityLeases()]);
    expect(leases()).toEqual([
      [1, 1],
      [1, 1],
    ]);

    const untouched = second.avatar("writer");
    first.ensure.mockClear();
    revision += 1;
    first.agentIdentity.invalidate(["writer", "reader"]);
    expect(first.ensure).toHaveBeenCalledTimes(6);
    await waitFor(() => expect(shown()).toEqual(expected(Array(6).fill("writer"), untouched)));

    first.ensure.mockClear();
    mounted[1]?.handle.update({ agentId: "reader", label: "Reader" });
    expect(first.ensure).toHaveBeenCalledWith(["reader"]);
    await first.setRoster({ defaultId: "reader" });
    await waitFor(() =>
      expect(shown()).toEqual(
        expected(["reader", "reader", "writer", "reader", "writer", "writer"], untouched),
      ),
    );

    factories[0]?.lifetime.abort();
    expect(leases()[0]).toEqual([1, 1]);
    factories[1]?.lifetime.abort();
    expect(leases()).toEqual([
      [0, 0],
      [1, 1],
    ]);
    factories.forEach(({ onError }) => expect(onError).not.toHaveBeenCalled());
  });

  it("offers the agents of the roster in place of those that a plugin names", async () => {
    prepareJsdomForPopovers();
    const agent = (emoji: string, id = "writer") => ({ id, identity: { emoji } });
    const { context, setRoster } = await createApplication([
      agent("🦊"),
      agent("🐙"),
      agent("🦉", "reader"),
    ]);
    provideContext(context);
    const { components, container, onError } = createPluginComponents(context);
    const onSelect = vi.fn();
    const props = {
      accessibleLabel: "Agent",
      value: "default",
      onSelect,
      options: [
        { value: "default", label: "Default", agent: agent("🐢") },
        { value: "none", label: "No agent" },
      ],
    };
    const handle = components.mountAgentPicker(container, props);
    const trigger = () => container.querySelector("button");
    const shown = (emoji: string) =>
      waitFor(() =>
        expect(
          trigger()?.querySelector<HTMLElement>(".identity-avatar__text")?.dataset["avatar"],
        ).toBe(emoji),
      );
    await shown("🦊");

    await setRoster({ agents: [agent("🐝")] });
    await shown("🐝");
    await setRoster({ agents: [] });
    await shown("🐢");
    clickOn(trigger()!);
    await waitFor(() => expect(document.querySelectorAll("[role=option]")).toHaveLength(2));
    document.querySelectorAll<HTMLElement>("[role=option]")[1]?.click();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("none");
    // The choice belongs to the plugin.
    await shown("🐢");
    handle.update({ ...props, value: "none" });
    await waitFor(() => expect(trigger()?.textContent).toContain("No agent"));

    handle.dispose();
    expect(container.childElementCount).toBe(0);
    expect(() => handle.update(props)).toThrow("This plugin component has been disposed.");
    expect(onError).not.toHaveBeenCalled();
  });

  it("draws, changes and removes glyphs beside each other", async () => {
    const { context } = await createApplication([]);
    provideContext(context);
    const { components, container, onError } = createPluginComponents(context);
    expect(components.resolveAppearanceColor("#206040")).toBe("#206040");
    const props = { icon: "bot", color: "blue", fallback: "B" };
    const handle = components.mountAppearanceGlyph(container, props);
    const sibling = components.mountAppearanceGlyph(container, { ...props, color: "#206040" });
    const glyph = (index = 0) =>
      container.querySelectorAll<HTMLElement>("openclaw-appearance-glyph")[index];
    const color = (index?: number) => glyph(index)?.style.getPropertyValue("--appearance-color");
    await waitFor(() => expect(glyph(1)?.querySelector("svg")).toBeTruthy());
    expect([color(), color(1)]).toEqual(["var(--session-color-blue)", "#206040"]);

    handle.update({ ...props, color: null });
    flush();
    expect([color(), color(1)]).toEqual(["var(--muted)", "#206040"]);
    const icon = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg'/>")}`;
    handle.update({ ...props, icon });
    flush();
    expect(glyph()?.querySelector("img")).toMatchObject({ src: icon, alt: "" });
    expect(glyph()?.querySelector("svg")).toBeNull();
    handle.update({ ...props, icon: null });
    flush();
    expect(glyph()?.textContent?.trim()).toBe("B");

    handle.dispose();
    expect(color()).toBe("#206040");
    sibling.dispose();
    expect(container.childElementCount).toBe(0);
    expect(onError).not.toHaveBeenCalled();
  });

  it("keeps the content and the refusal of a dialog across updates", async () => {
    const { context } = await createApplication([]);
    provideContext(context);
    const { components, container, onError } = createPluginComponents(context);
    const content = document.createElement("input");
    content.autofocus = true;
    const onCancel = vi.fn(() => true);
    const props = {
      label: "New card",
      content,
      onCancel,
      className: "card-dialog  wide",
      style: "--card: 1px",
    };
    const handle = components.mountDialog(container, props);
    const modal = () => container.querySelector<HTMLElement>("openclaw-modal-dialog");
    await waitFor(() => expect(modal()).not.toBeNull());
    await dom.completeFrames();
    const host = modal() as HTMLElement;
    const dialog = nativeDialog(host);
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(content);
    expect(host).toHaveProperty("className", "card-dialog wide");
    expect(host.style.getPropertyValue("--card")).toBe("1px");
    expect(host.dataset).toHaveProperty("pluginDialog");
    content.value = "Unsaved notes";

    const veto = vi.fn(() => false);
    handle.update({ label: "Saving card", content, onCancel: veto });
    flush();
    expect(nativeDialog(host)).toBe(dialog);
    expect(content).toMatchObject({ isConnected: true, value: "Unsaved notes" });
    expect(dialog.getAttribute("aria-label")).toBe("Saving card");
    expect(host.className).toBe("");
    press("Escape", dialog);
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    await dom.completeFrames();
    expect(veto).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);

    const replacement = document.createElement("textarea");
    handle.update({ ...props, content: replacement });
    flush();
    expect(content.isConnected).toBe(false);
    expect(dialog.contains(replacement)).toBe(true);
    handle.dispose();
    expect(container.childElementCount).toBe(0);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports a missing dashboard, and shows the one that is registered", async () => {
    const { context } = await createApplication([]);
    provideContext(context);
    const { components, container, onError } = createPluginComponents(context);
    const props = {
      session: { sessionKey: "agent:main:main" },
      canMutate: true,
      canGrant: true,
    };
    components.mountDashboard(container, props);
    await waitFor(() =>
      expect(onError).toHaveBeenCalledExactlyOnceWith(
        new Error("The session dashboard is not available to plugins here."),
      ),
    );
    expect(container.childElementCount).toBe(0);

    onTestFinished(registerPluginDashboard(async () => Board));
    const handle = components.mountDashboard(container, props);
    // The connection may change cards, and may not grant what a widget asks for.
    await waitFor(() => expect(container.textContent).toBe("agent:main:main true false true"));
    handle.update({ ...props, canMutate: false, presented: false });
    flush();
    expect(container.textContent).toBe("agent:main:main false false false");
  });

  it("mounts nothing for a plugin that has ended", async () => {
    const { context } = await createApplication([]);
    provideContext(context);
    const { components, container, lifetime, onError } = createPluginComponents(context);
    components.mountAppearanceGlyph(container, { icon: "bot", color: null, fallback: "" });
    lifetime.abort();
    await vi.dynamicImportSettled();
    expect(container.childElementCount).toBe(0);
    expect(() =>
      components.mountAppearanceGlyph(container, { icon: "bot", color: null, fallback: "" }),
    ).toThrow();
    expect(onError).not.toHaveBeenCalled();
  });
});

@Component({
  selector: "app-test-board",
  template: "{{ session().sessionKey }} {{ canMutate() }} {{ canGrant() }} {{ presented() }}",
})
class Board {
  readonly session = input.required<{ sessionKey: string }>();
  readonly client = input<unknown>();
  readonly connected = input(false);
  readonly canMutate = input(false);
  readonly canGrant = input(false);
  readonly presented = input(false);
}
