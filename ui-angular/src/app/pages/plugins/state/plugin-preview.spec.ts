import { describe, expect, it, onTestFinished, vi } from "vitest";
import { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import { createRoot } from "../../agents/state/testing/page-root";
import { createCredentialPresentation } from "./credential-presentation";
import { createPluginPreview } from "./plugin-preview";
import {
  createClient,
  createContext,
  createGateway,
  createPluginsRouteLocation,
} from "./testing/plugin-fixtures";

const skill = { source: "installed", pluginId: "tea", skillName: "brew" } as const;
const file = (content: string) => ({
  entryPath: "SKILL.md",
  files: [{ path: "SKILL.md", status: "ready", content }],
});

function openPreview() {
  const read = vi.fn(async (): Promise<unknown> => file("Steep for three minutes."));
  const { client } = createClient(async () => read());
  const source = createGateway(client);
  const gateway = new GatewayPageBinding(() => {}, { getGateway: () => source.gateway });
  gateway.connect();
  const { preview, dispose } = createRoot((close) => ({
    preview: createPluginPreview(gateway),
    dispose: close,
  }));
  onTestFinished(() => {
    dispose();
    gateway.dispose();
  });
  return { ...source, client, preview, read };
}

describe("plugin previews", () => {
  it("shows only the skill that was opened last", async () => {
    const { preview, read } = openPreview();
    const first = Promise.withResolvers<unknown>();
    read.mockReturnValueOnce(first.promise);
    const opening = preview.open(skill);
    expect(preview.read().skill?.document.status).toBe("loading");
    await preview.open({ ...skill, skillName: "serve" });
    first.resolve(file("late"));
    await opening;
    expect(preview.read().skill).toMatchObject({
      request: { skillName: "serve" },
      document: { status: "ready", content: "Steep for three minutes." },
    });
  });

  it("retries a failure, but not a document that is too large", async () => {
    const { preview, read } = openPreview();
    read.mockRejectedValueOnce(new Error("disk is busy"));
    await preview.open(skill);
    expect(preview.read().skill?.document).toMatchObject({ status: "error", retryable: true });
    read.mockResolvedValueOnce({
      entryPath: "SKILL.md",
      files: [{ path: "SKILL.md", status: "too-large" }],
    });
    preview.retry();
    await vi.waitFor(() =>
      expect(preview.read().skill?.document).toMatchObject({ status: "error", retryable: false }),
    );
    preview.retry();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("ignores an answer from before a reconnect or after closing", async () => {
    const { preview, read, client, emit } = openPreview();
    const slow = Promise.withResolvers<unknown>();
    read.mockReturnValue(slow.promise);
    const opening = preview.open(skill);
    emit(client, false);
    const closed = preview.open(skill);
    preview.close();
    slow.resolve(file("late"));
    await Promise.all([opening, closed]);
    expect(preview.read().skill).toBeNull();
  });

  it("replaces a skill with the details of a tool that has some", async () => {
    const { preview } = openPreview();
    await preview.open(skill);
    preview.openTool({ id: "boil", label: "Boil", description: "Boils water." });
    expect(preview.read()).toMatchObject({ skill: null, capability: { kind: "tool" } });
    preview.openTool({ id: "pour", label: "Pour" });
    expect(preview.read().capability).toBeNull();
  });
});

describe("the lifetime of a shown credential", () => {
  it("ends when the address changes or the page closes", async () => {
    const { client } = createClient(async () => ({}));
    const context = createContext(createGateway(client).gateway);
    let location = createPluginsRouteLocation("/settings/plugins/tea");
    const listeners = new Set<(state: { location: typeof location }) => void>();
    Object.assign(context.router, {
      getState: () => ({ location }),
      subscribe: (listener: (state: { location: typeof location }) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    const { presentation, dispose } = createRoot((close) => ({
      presentation: createCredentialPresentation(context.router),
      dispose: close,
    }));
    const shown = presentation.lifetime;
    listeners.forEach((listener) => listener({ location }));
    expect(presentation.lifetime).toBe(shown);
    location = createPluginsRouteLocation("/settings/plugins/coffee");
    listeners.forEach((listener) => listener({ location }));
    await shown;
    const next = presentation.lifetime;
    dispose();
    await next;
    expect(listeners.size).toBe(0);
  });
});
