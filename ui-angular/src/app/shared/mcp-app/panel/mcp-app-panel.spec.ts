import { TestBed } from "@angular/core/testing";
import type { McpAppSettings } from "@openclaw-src/shared/mcp-app-extensions.js";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import type { McpAppViewElement } from "@ui/components/mcp-app-view-types.ts";
import type { GatewayRequestHandler } from "@ui/test-helpers/gateway-client.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { createFakeViewOwner, loadedView } from "../testing/fake-view-owner";
import { createMcpAppContext } from "../testing/mcp-app-context";
import { McpAppView } from "../view/mcp-app-view";
import { MCP_APP_VIEW } from "../view/mcp-app-view.token";
import { MCP_APP_VIEW_OWNER } from "../view/mcp-app-view-owner";
import { McpAppPanel } from "./mcp-app-panel";

prepareJsdomForCarbon();
beforeEach(() => document.body.replaceChildren());

type Options = { launch?: Partial<McpAppOpenDetail>; preload?: () => Promise<void> };

async function setup(request: GatewayRequestHandler, options: Options = {}) {
  const application = createMcpAppContext(request);
  const owner = createFakeViewOwner();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: application.context },
      { provide: MCP_APP_VIEW, useValue: loadedView(McpAppView, options.preload) },
      { provide: MCP_APP_VIEW_OWNER, useValue: owner.create },
    ],
  });
  const launch: McpAppOpenDetail = {
    owner: application.client,
    sessionKey: "agent:main:one",
    agentId: "main",
    serverName: "parts",
    entrypoint: {
      toolName: "open",
      title: "Parts app",
      resourceUri: "ui://parts/app",
      entrypoint: { type: "global" },
    },
    ...options.launch,
  };
  const retire = new Set<() => void>();
  const fixture = TestBed.createComponent(McpAppPanel);
  document.body.append(fixture.nativeElement);
  fixture.componentRef.setInput("launch", launch);
  fixture.componentRef.setInput("observeRetirement", (callback: () => void) => {
    retire.add(callback);
    return () => void retire.delete(callback);
  });
  const page = fixture.nativeElement as HTMLElement;
  const open = async (next: Partial<McpAppOpenDetail> | undefined) => {
    fixture.componentRef.setInput("launch", next && { ...launch, ...next });
    await fixture.whenStable();
  };
  return {
    ...application,
    ...owner,
    fixture,
    page,
    launch,
    retire,
    open,
    view: () => page.querySelector<McpAppViewElement>("mcp-app-view"),
    alert: () => page.querySelector('[role="alert"]'),
    status: () => page.querySelector('[role="status"]'),
    input: () => page.querySelector<HTMLInputElement>("input")!,
    submit: () => page.querySelector<HTMLButtonElement>('button[type="submit"]')!,
    button: (text: string) =>
      [...page.querySelectorAll("button")].find((item) => item.textContent?.trim() === text)!,
    async edit(name: string) {
      const field = page.querySelector<HTMLInputElement>("input")!;
      field.value = name;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await fixture.whenStable();
    },
    save: () =>
      page.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true })),
  };
}

const settings = (name: string): McpAppSettings => ({
  schema: { type: "object", properties: { name: { type: "string", title: "Name" } } },
  values: { name },
});

describe("McpAppPanel with an app", () => {
  it("starts the app only when it can be shown", async () => {
    const preload = createDeferred();
    const request = vi.fn(async () => ({ viewId: "view-one" }));
    const { view, status, launch } = await setup(request, {
      preload: () => preload.promise,
      launch: { filePath: "/parts.step", deepLink: "/first", quickAction: true },
    });
    await vi.waitFor(() => expect(status()?.textContent).toBe("Loading plugin apps…"));
    expect(request).not.toHaveBeenCalled();
    preload.resolve();
    await vi.waitFor(() => expect(view()).not.toBeNull());
    expect(request).toHaveBeenCalledExactlyOnceWith("mcp.app.launch", {
      sessionKey: "agent:main:one",
      agentId: "main",
      serverName: "parts",
      toolName: "open",
      entrypointType: "global",
      quickAction: true,
      filePath: "/parts.step",
      deepLink: "/first",
    });
    expect(view()).toMatchObject({
      sessionKey: launch.sessionKey,
      agentId: "main",
      viewId: "view-one",
      title: "Parts app",
      deepLink: "/first",
      relaunching: false,
    });
  });

  it("asks the gateway for nothing when the view cannot be loaded, and tries again", async () => {
    const request = vi.fn(async () => ({ viewId: "view-one" }));
    const preload = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("The view is missing"))
      .mockResolvedValue(undefined);
    const { alert, view, button } = await setup(request, { preload });
    await vi.waitFor(() => expect(alert()?.textContent).toBe("The view is missing"));
    expect(request).not.toHaveBeenCalled();
    button("Try again").click();
    await vi.waitFor(() => expect(view()).not.toBeNull());
    expect(alert()).toBeNull();
    expect(request).toHaveBeenCalledOnce();
  });

  it("keeps the old app and its launch until it has saved its state", async () => {
    const request = vi.fn(async (_method: string, params: unknown) => ({
      viewId: `${(params as { serverName: string }).serverName}-view`,
    }));
    const { view, launch, open } = await setup(request);
    await vi.waitFor(() => expect(view()).not.toBeNull());
    const first = view()!;
    await open({ deepLink: "/second", entrypoint: { ...launch.entrypoint, title: "Updated app" } });
    expect(view()).toBe(first);
    expect(first).toMatchObject({ deepLink: "/second", title: "Updated app" });
    expect(request).toHaveBeenCalledOnce();

    const retirement = createDeferred();
    Object.defineProperty(first, "teardown", { value: vi.fn(() => retirement.promise) });
    await open({ sessionKey: "agent:b:one", agentId: "b", serverName: "b" });
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(first.teardown).toHaveBeenCalledOnce();
    expect(view()).toBe(first);
    expect(first).toMatchObject({ sessionKey: "agent:main:one", viewId: "parts-view" });
    expect(first.title).toBe("Updated app");
    retirement.resolve();
    await vi.waitFor(() => {
      expect(view()).not.toBe(first);
      expect(view()).toMatchObject({ sessionKey: "agent:b:one", viewId: "b-view" });
    });
    expect(first.isConnected).toBe(false);
  });

  it("starts an ended app again", async () => {
    const second = createDeferred<{ viewId: string }>();
    const request = vi
      .fn()
      .mockResolvedValueOnce({ viewId: "view-one" })
      .mockReturnValueOnce(second.promise);
    const { view, owners, button } = await setup(request);
    await vi.waitFor(() => expect(view()).not.toBeNull());
    owners[0]!.set({ inactive: "ended", error: null });
    await vi.waitFor(() => expect(button("Relaunch")).toBeDefined());
    button("Relaunch").click();
    await vi.waitFor(() => expect(button("Relaunch").disabled).toBe(true));
    second.resolve({ viewId: "view-two" });
    await vi.waitFor(() => expect(view()!.viewId).toBe("view-two"));
  });

  it.each([
    { answer: { toolResult: { isError: true } }, role: "alert", text: "couldn’t confirm" },
    { answer: {}, role: "alert", text: "couldn’t confirm" },
    { answer: { toolResult: {} }, role: "status", text: "App action completed." },
  ])("reports the result of an app without a view ($role)", async ({ answer, role, text }) => {
    const { page, view } = await setup(vi.fn(async () => answer));
    await vi.waitFor(() =>
      expect(page.querySelector(`[role="${role}"]`)?.textContent).toContain(text),
    );
    expect(view()).toBeNull();
  });

  it("drops the answer when the panel is closed meanwhile", async () => {
    const answer = createDeferred<{ viewId: string }>();
    const { retire, status, view, alert, fixture } = await setup(vi.fn(() => answer.promise));
    await vi.waitFor(() => expect(status()).not.toBeNull());
    [...retire].forEach((callback) => callback());
    await fixture.whenStable();
    expect(status()).toBeNull();
    answer.resolve({ viewId: "view-one" });
    await vi.waitFor(() => expect(retire.size).toBe(0));
    await fixture.whenStable();
    expect(view()).toBeNull();
    expect(alert()).toBeNull();
  });

  it("does not start anything for another connection", async () => {
    const request = vi.fn(async () => ({}));
    const { fixture, open, client, patch } = await setup(request, { launch: { owner: null } });
    await fixture.whenStable();
    expect(request).not.toHaveBeenCalled();
    patch({ phase: "reconnecting" });
    await open({ owner: client, serverName: "other" });
    expect(request).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain("Reconnect to use this app.");
    await open(undefined);
    expect(fixture.nativeElement.textContent.trim()).toBe("");
  });
});

describe("McpAppPanel with settings", () => {
  const open = (request: GatewayRequestHandler) => setup(request, { launch: { settings: true } });

  it("says that it reads the settings, reports the failure and tries again", async () => {
    const read = createDeferred<McpAppSettings>();
    const request = vi
      .fn()
      .mockReturnValueOnce(read.promise)
      .mockResolvedValue(settings("Library"));
    const { page, status, alert, input, button } = await open(request);
    await vi.waitFor(() => expect(status()).not.toBeNull());
    expect(page.querySelector("form")).toBeNull();
    read.reject(new Error("Settings unavailable"));
    await vi.waitFor(() => expect(alert()?.textContent).toBe("Settings unavailable"));
    expect(status()).toBeNull();
    button("Try again").click();
    await vi.waitFor(() => expect(input().value).toBe("Library"));
    expect(alert()).toBeNull();
    expect(request).toHaveBeenLastCalledWith("mcp.app.settings", {
      sessionKey: "agent:main:one",
      agentId: "main",
      serverName: "parts",
      action: "read",
    });
  });

  it("reads again after a save that was not confirmed, without sending it twice", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(settings("Library"))
      .mockResolvedValueOnce({ toolResult: { isError: true } })
      .mockResolvedValueOnce(settings("Shelves"));
    const { alert, input, submit, button, edit, save } = await open(request);
    await vi.waitFor(() => expect(input()?.value).toBe("Library"));
    await edit("Shelves");
    save();
    await vi.waitFor(() =>
      expect(alert()?.textContent).toBe(
        "OpenClaw couldn’t confirm that this app request succeeded.",
      ),
    );
    expect(request).toHaveBeenCalledTimes(2);
    button("Try again").click();
    await vi.waitFor(() => expect(submit().disabled).toBe(true));
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
    expect(alert()).toBeNull();
    expect(input().value).toBe("Shelves");
    expect(request).toHaveBeenLastCalledWith(
      "mcp.app.settings",
      expect.objectContaining({ action: "read" }),
    );
  });

  it("keeps the edited form while it saves, and also after a refusal", async () => {
    const retry = createDeferred<object>();
    const request = vi
      .fn()
      .mockResolvedValueOnce(settings("Library"))
      .mockRejectedValueOnce(new Error("Save unavailable"))
      .mockReturnValueOnce(retry.promise)
      .mockResolvedValue(settings("Stored"));
    const { page, alert, input, submit, edit, save } = await open(request);
    await vi.waitFor(() => expect(input()?.value).toBe("Library"));
    const form = page.querySelector("form");
    await edit("Shelves");
    save();
    await vi.waitFor(() => expect(alert()?.textContent).toBe("Save unavailable"));
    expect(input().value).toBe("Shelves");
    await vi.waitFor(() => expect(submit().disabled).toBe(false));
    save();
    await vi.waitFor(() => {
      expect(submit().disabled).toBe(true);
      expect(alert()).toBeNull();
    });
    expect(input().value).toBe("Shelves");
    retry.resolve({});
    await vi.waitFor(() => expect(input().value).toBe("Stored"));
    await vi.waitFor(() => expect(input().disabled).toBe(false));
    expect(submit().disabled).toBe(true);
    expect(page.querySelector("form")).toBe(form);
    expect(page.textContent).toContain("App settings saved.");
    expect(request).toHaveBeenCalledWith("mcp.app.settings", {
      sessionKey: "agent:main:one",
      agentId: "main",
      serverName: "parts",
      action: "update",
      arguments: { set: { name: "Shelves" } },
    });
  });

  it("opens the view of a tool, and the settings again from there", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        ...settings("Library"),
        layout: [
          { kind: "group", title: "Tools", items: [{ kind: "tool", tool: "sort", title: "Sort" }] },
        ],
      })
      .mockResolvedValueOnce({ viewId: "sort-view" })
      .mockResolvedValue(settings("Library"));
    const { page, view, button } = await open(request);
    await vi.waitFor(() => expect(button("Sort")).toBeDefined());
    expect(button("App settings")).toBeUndefined();
    button("Sort").click();
    await vi.waitFor(() => expect(view()?.viewId).toBe("sort-view"));
    expect(page.querySelector("form")).toBeNull();
    button("App settings").click();
    await vi.waitFor(() => expect(page.querySelector("form")).not.toBeNull());
    await vi.waitFor(() => expect(view()).toBeNull());
  });

  it.each(["read", "save"])(
    "drops a %s of the last app without touching the form of the next",
    async (operation) => {
      const pending = createDeferred<McpAppSettings>();
      const request = vi.fn();
      if (operation === "save") {
        request.mockResolvedValueOnce(settings("Library"));
      }
      request.mockReturnValueOnce(pending.promise).mockResolvedValue(settings("Successor"));
      const page = await open(request);
      if (operation === "save") {
        await vi.waitFor(() => expect(page.input()?.value).toBe("Library"));
        await page.edit("Pending");
        page.save();
        await vi.waitFor(() => expect(page.input().disabled).toBe(true));
      } else {
        await vi.waitFor(() => expect(page.status()).not.toBeNull());
      }
      page.retire.forEach((callback) => callback());
      await page.open({ serverName: "successor" });
      await vi.waitFor(() => expect(page.input()?.value).toBe("Successor"));
      expect(page.input().disabled).toBe(false);
      await page.edit("Successor draft");
      expect(page.submit().disabled).toBe(false);
      if (operation === "read") {
        pending.resolve(settings("Retired"));
      } else {
        pending.reject(new Error("Retired failure"));
      }
      await pending.promise.catch(() => undefined);
      await page.fixture.whenStable();
      expect(page.input().value).toBe("Successor draft");
      expect(page.alert()).toBeNull();
    },
  );
});
