import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createAgentMemory } from "./memory-panel";
import {
  createPageFixture,
  eventually,
  settle,
  type Handlers,
  type PageFixture,
} from "./testing/page-fixture";
import { installToasts } from "./testing/page-root";

const METHODS = ["wiki.overview", "wiki.importInsights", "wiki.get", "config.openFile"];
const overview = (totalItems: number) => ({ totalItems, clusters: [] });
const wikiPage = (content: string) => ({ title: "Page", path: "page.md", content });

let fixture: PageFixture;

afterEach(() => fixture.dispose());

async function openMemory(
  handlers: Handlers = {},
  options: { methods?: string[]; config?: Record<string, unknown> } = {},
) {
  fixture = await createPageFixture({ methods: options.methods ?? METHODS, handlers, ...options });
  const page = fixture.open(() =>
    createAgentMemory(fixture.context, {
      read: () => fixture.context.settingsAgentSelection.state.selectedId,
      subscribe: (notify) => fixture.context.settingsAgentSelection.subscribe(notify),
    }),
  );
  await settle();
  return { memory: page.value, close: page.close };
}

describe("agent wiki", () => {
  it("reads both resources for the selected agent and again for another one", async () => {
    const { memory } = await openMemory({
      "wiki.overview": (params) => overview(Object(params).agentId === "main" ? 1 : 2),
      "wiki.importInsights": () => ({ clusters: [] }),
    });
    await eventually(() =>
      expect(memory.view()).toMatchObject({
        agentId: "main",
        overview: { value: { totalItems: 1 }, loading: false, error: null },
      }),
    );
    const slow = Promise.withResolvers<unknown>();
    fixture.handlers["wiki.overview"] = () => slow.promise;
    void memory.refreshOverview();
    await settle();
    expect(memory.view().overview).toMatchObject({ value: { totalItems: 1 }, loading: true });
    fixture.handlers["wiki.overview"] = () => overview(2);
    fixture.select("writer");
    expect(memory.view().overview.value).toBeNull();
    await eventually(() => expect(memory.view().overview.value?.totalItems).toBe(2));
    slow.resolve(overview(1));
    await settle();
    expect(memory.view()).toMatchObject({
      agentId: "writer",
      overview: { value: { totalItems: 2 } },
    });
  });

  it("keeps the last value beside a failure and retries only that resource", async () => {
    const { memory } = await openMemory({ "wiki.overview": () => overview(1) });
    fixture.handlers["wiki.overview"] = () => {
      throw new Error("index is locked");
    };
    await memory.refreshOverview();
    expect(memory.view().overview).toMatchObject({ value: { totalItems: 1 }, loading: false });
    expect(memory.view().overview.error).toContain("index is locked");
    const imports = fixture.calls("wiki.importInsights").length;
    fixture.handlers["wiki.overview"] = () => overview(3);
    await memory.refreshOverview();
    expect(memory.view().overview).toMatchObject({ value: { totalItems: 3 }, error: null });
    expect(fixture.calls("wiki.importInsights")).toHaveLength(imports);
  });

  it("sends nothing for a gateway without the wiki methods", async () => {
    const { memory } = await openMemory({}, { methods: [] });
    expect(memory.view().overview).toEqual({ value: null, loading: false, error: null });
    expect(fixture.calls("wiki.overview")).toEqual([]);
  });
});

describe("wiki page preview", () => {
  it.each(["agent", "client", "access"])("closes when the %s changes", async (change) => {
    const { memory } = await openMemory();
    const old = Promise.withResolvers<unknown>();
    fixture.handlers["wiki.get"] = () => old.promise;
    const reading = memory.openPage("notes/old.md");
    expect(memory.view().preview).toMatchObject({ loading: true, page: { path: "notes/old.md" } });
    if (change === "agent") {
      fixture.select("writer");
    } else if (change === "client") {
      fixture.replaceClient();
    } else {
      fixture.publish({ hello: gatewayHelloForMethods([], []) });
    }
    expect(memory.view().preview).toBeNull();
    old.resolve(wikiPage("late"));
    await reading;
    expect(memory.view().preview).toBeNull();
  });

  it("reads an open page again after a reconnect and ignores the earlier answer", async () => {
    const { memory } = await openMemory();
    const reads = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let next = 0;
    fixture.handlers["wiki.get"] = () => reads[next++]?.promise;
    void memory.openPage("page.md");
    const { hello } = fixture.gateway.snapshot;
    fixture.publish({ phase: "reconnecting", hello: null });
    fixture.publish({ phase: "connected", hello });
    await eventually(() => expect(next).toBe(2));
    reads[1]?.resolve(wikiPage("new"));
    await eventually(() => expect(memory.view().preview?.page.content).toBe("new"));
    reads[0]?.resolve(wikiPage("old"));
    await settle();
    expect(memory.view().preview).toMatchObject({ page: { content: "new" }, loading: false });
  });

  it("shows why a page could not be read", async () => {
    const { memory } = await openMemory({
      "wiki.get": () => {
        throw new Error("page is gone");
      },
    });
    await memory.openPage("page.md");
    expect(memory.view().preview).toMatchObject({ loading: false, page: { path: "page.md" } });
    expect(memory.view().preview?.error).toContain("page is gone");
    memory.closePage();
    expect(memory.view().preview).toBeNull();
  });
});

describe("memory actions", () => {
  it("opens the config file once at a time and reports a failure", async () => {
    const toasts = installToasts();
    const { memory } = await openMemory();
    const opening = Promise.withResolvers<void>();
    const openFile = vi.spyOn(fixture.runtimeConfig, "openFile");
    openFile.mockReturnValueOnce(opening.promise);
    const first = memory.openConfig();
    await memory.openConfig();
    expect(openFile).toHaveBeenCalledTimes(1);
    expect(memory.view().configOpening).toBe(true);
    opening.reject(new Error("no editor"));
    await first;
    expect(memory.view().configOpening).toBe(false);
    expect(toasts().map(({ message }) => message)).toEqual(["no editor"]);
  });

  it("does not open the config file without admin access", async () => {
    const { memory } = await openMemory();
    const openFile = vi.spyOn(fixture.runtimeConfig, "openFile");
    fixture.publish({ hello: gatewayHelloForMethods(METHODS, ["operator.read"]) });
    expect(memory.view().canOpenConfig).toBe(false);
    await memory.openConfig();
    expect(openFile).not.toHaveBeenCalled();
  });

  it("leads to the knowledge plugin only when that keeps the memory", async () => {
    const { memory } = await openMemory(
      {},
      { config: { plugins: { slots: { memory: "knowledge" } } } },
    );
    await eventually(() => expect(memory.view().hasKnowledge).toBe(true));
    memory.openKnowledge("tea");
    expect(fixture.navigate).toHaveBeenCalledWith("plugin", {
      pathname: expect.any(String),
      search: expect.stringContaining("p.agent=main&p.view=search&p.q=tea"),
    });
  });

  it("stops with the panel", async () => {
    const { memory, close } = await openMemory();
    const slow = Promise.withResolvers<unknown>();
    fixture.handlers["wiki.get"] = () => slow.promise;
    const reading = memory.openPage("page.md");
    close();
    const requests = fixture.request.mock.calls.length;
    slow.resolve(wikiPage("late"));
    await reading;
    fixture.select("writer");
    fixture.publish({ phase: "reconnecting" });
    fixture.publish({ phase: "connected" });
    TestBed.tick();
    expect(fixture.calls("wiki.overview").length).toBeGreaterThan(0);
    expect(
      fixture.request.mock.calls.slice(requests).filter(([method]) => method.startsWith("wiki.")),
    ).toEqual([]);
  });
});
