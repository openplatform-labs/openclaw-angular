import { computed, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  McpAppDiscoveredServer,
  McpAppMentionResult,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { getChatAttachmentDataUrl } from "@ui/pages/chat/attachment-payload-store.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { createPlusMenu } from "./plus-menu";
import { flattenEntries } from "./plus-menu-entries";

const PARTS: McpAppDiscoveredServer = {
  serverName: "parts",
  label: "Parts",
  entrypoints: [],
  mentionTool: "search",
};
const MANUALS: McpAppDiscoveredServer = { ...PARTS, serverName: "manuals", label: "Manuals" };
const GEAR = {
  type: "resource_link" as const,
  uri: "file:///parts/gear.txt",
  name: "Gear",
  description: "Brass gear",
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(search = vi.fn<() => Promise<unknown>>().mockResolvedValue({ resources: [GEAR] })) {
  const request = vi.fn(async () => await search());
  const gateway = createGatewayFixture({ client: gatewayClient(request) });
  const servers = signal<readonly McpAppDiscoveredServer[]>([PARTS]);
  const session = signal("agent:main:main");
  const canAttach = signal(true);
  const write = vi.fn<(attachments: ChatAttachment[]) => void>();
  const refreshDeferred = vi.fn();
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway.gateway }],
  });
  const injector = createPageInjector();
  const focus = vi.fn();
  const catalog = {
    available: () => true,
    servers,
    target: () => ({ sessionKey: session(), agentId: "main" }),
    refreshDeferred,
  };
  const menu = runInInjectionContext(injector, () =>
    createPlusMenu({
      attachments: computed(() => (canAttach() ? { onAttachmentsChange: write } : {})),
      capabilities: signal(null),
      toolOverrides: signal(null),
      disabled: signal(false),
      resources: signal(catalog),
      inputHandle: { open: () => true },
      focus,
    }),
  );
  const settle = async (milliseconds = 0) => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(milliseconds);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
  };
  const rows = () => flattenEntries(menu.entries());
  const find = (label: string) =>
    rows().find((entry) => entry.kind === "item" && entry.label === label);
  return {
    menu,
    request,
    search,
    gateway,
    servers,
    session,
    canAttach,
    write,
    focus,
    refreshDeferred,
    settle,
    find,
    alert: () =>
      rows().flatMap((entry) =>
        entry.kind === "message" && entry.role === "alert" ? [entry.text] : [],
      ),
    pick: (label: string) => menu.select(find(label)?.id ?? "nothing"),
    edit(text: string) {
      const field = rows().find((entry) => entry.kind === "search");
      if (field?.kind === "search") {
        field.change(text);
      }
    },
    async open() {
      menu.setOpen(true);
      menu.select("open-resources");
      await settle();
    },
  };
}

it("attaches the full reference from its supplying app only when the draft accepts files", async () => {
  const resource = { ...GEAR, title: "Gear/spec" };
  const page = setup(vi.fn(async () => ({ resources: [resource] })));
  page.canAttach.set(false);
  await page.open();
  expect(page.refreshDeferred).toHaveBeenCalledOnce();
  expect(page.pick("Gear/spec")).toBe(false);
  expect(page.alert()).toEqual([expect.stringContaining("Couldn’t add this resource")]);

  page.servers.set([MANUALS, PARTS]);
  await page.settle();
  expect(page.find("Parts")).toMatchObject({ id: "choose-app" });
  page.canAttach.set(true);
  vi.useRealTimers();
  expect(page.pick("Gear/spec")).toBe(true);
  expect(page.menu.open()).toBe(false);
  const read = () => {
    const last = page.write.mock.calls.at(-1)?.[0]?.[0];
    expect(last).toMatchObject({ fileName: "Gear-spec.txt", origin: "file" });
    const url = last && getChatAttachmentDataUrl(last);
    expect(url).toBeTruthy();
    return url ?? "";
  };
  const url = await vi.waitFor(read);
  expect(JSON.parse(atob(url.split(",")[1] ?? ""))).toEqual({ serverName: "parts", resource });
  expect(page.search).toHaveBeenCalledOnce();
});

it("explains unsupported results and retries the same search", async () => {
  const page = setup(
    vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce({ resources: [] })
      .mockRejectedValueOnce(
        Object.assign(new Error("internal schema detail"), {
          details: { code: "MCP_APP_UNSUPPORTED_MENTION_RESULT" },
        }),
      )
      .mockResolvedValue({ resources: [GEAR] }),
  );
  await page.open();
  page.edit("brass");
  await page.settle(149);
  expect(page.search).toHaveBeenCalledOnce();
  await page.settle(1);
  expect(page.alert()).toEqual(["This app returned a resource list OpenClaw can’t read."]);
  page.menu.select("retry");
  await page.settle();
  expect(page.find("Gear")).toMatchObject({ note: "Brass gear" });
  expect(page.request).toHaveBeenLastCalledWith("mcp.app.mention", {
    sessionKey: "agent:main:main",
    agentId: "main",
    serverName: "parts",
    query: "brass",
  });
  expect(page.alert()).toEqual([]);
});

it("rejects stale clicks and answers of an older query or session", async () => {
  const first = Promise.withResolvers<McpAppMentionResult>();
  const previousSession = Promise.withResolvers<McpAppMentionResult>();
  const page = setup(
    vi
      .fn<() => Promise<unknown>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ resources: [GEAR] })
      .mockReturnValueOnce(previousSession.promise)
      .mockResolvedValue({ resources: [{ ...GEAR, name: "Washer" }] }),
  );
  await page.open();
  page.edit("brass");
  await page.settle(150);
  first.resolve({ resources: [] });
  await page.settle();
  const retained = page.find("Gear");
  expect(retained).toBeDefined();
  page.edit("second");
  expect(page.menu.select(retained?.id ?? "")).toBe(false);
  await page.settle(150);
  expect(page.search).toHaveBeenCalledTimes(3);

  page.servers.set([]);
  page.session.set("agent:main:other");
  await page.settle();
  expect(page.menu.view()).toBe("root");
  expect(page.find("Add from an app")).toBeUndefined();
  page.session.set("agent:main:main");
  page.servers.set([PARTS]);
  await page.open();
  expect(page.find("Washer")).toBeDefined();
  previousSession.resolve({ resources: [GEAR] });
  await page.settle();
  expect(page.find("Washer")).toBeDefined();
  expect(page.find("Gear")).toBeUndefined();
  expect(page.write).not.toHaveBeenCalled();
});

it("searches the app that was chosen", async () => {
  const page = setup();
  page.servers.set([PARTS, MANUALS]);
  await page.open();
  page.menu.select("choose-app");
  expect(page.focus).toHaveBeenLastCalledWith({ item: "app:parts" });
  page.menu.select("app:manuals");
  await page.settle();
  expect(page.request).toHaveBeenLastCalledWith(
    "mcp.app.mention",
    expect.objectContaining({ serverName: "manuals" }),
  );
  page.menu.select("choose-app");
  page.menu.select("back");
  expect(page.menu.view()).toBe("resources");
  page.menu.select("back");
  expect(page.menu.view()).toBe("root");
});

it("asks again on another connection, and not without one", async () => {
  const page = setup();
  await page.open();
  expect(page.search).toHaveBeenCalledOnce();
  page.gateway.publish({ client: null, phase: "reconnecting" });
  await page.settle();
  expect(page.search).toHaveBeenCalledOnce();
  const next = vi.fn(async () => ({ resources: [] }));
  page.gateway.publish({ client: gatewayClient(next), phase: "connected" });
  await page.settle();
  expect(next).toHaveBeenCalledOnce();
});
