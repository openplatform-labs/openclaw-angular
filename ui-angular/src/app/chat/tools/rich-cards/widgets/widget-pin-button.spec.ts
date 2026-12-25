import { mcpAppWidgetNameForViewId } from "@ui/lib/board/provider.ts";
import type { BoardProvider } from "@ui/lib/board/provider.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ToastService } from "../../../../core/toasts/toast.service";
import { flush, waitFor } from "../../cards/testing/settle";
import { mountView } from "../testing/mount-view";
import {
  boardProvider,
  canvasPreview,
  documentPreview,
  mountWidgetCard,
  pinButton,
} from "../testing/widget-cards";
import { WidgetPinButton } from "./widget-pin-button";

const sessionKey = "agent:main:main";
const failure = "Couldn’t pin to dashboard. Try again.";
const pinState = (button: HTMLButtonElement | null, label: string, disabled: boolean) => {
  expect(button?.getAttribute("aria-label")).toBe(label);
  expect(button?.disabled).toBe(disabled);
};
const context = () => [
  { provide: APPLICATION_CONTEXT, useValue: { gateway: createApplicationGateway().gateway } },
];

describe("Pinning a widget to the dashboard", () => {
  it("pins default-script Canvas HTML through the board provider", async () => {
    const pinWidget = vi.fn(async () => undefined);
    const { provider, snapshot } = boardProvider({ pinWidget });
    const { host, show } = mountWidgetCard(
      documentPreview("cv_release", {
        title: "Release status",
        viewId: " cv_release ",
        sandbox: undefined,
      }),
      { boardProvider: provider },
      context(),
    );
    pinButton(host)?.click();
    expect(pinWidget).toHaveBeenCalledWith({
      docId: "cv_release",
      name: "canvas-cv_release",
      title: "Release status",
    });

    snapshot.set({ widgets: [{ name: "release-status" }] });
    show(
      documentPreview("cv_release", { viewId: "cv_release", boardWidgetName: "release-status" }),
      { boardProvider: provider },
    );
    pinState(pinButton(host), "Pinned", true);
  });

  it("retains pin feedback through title updates and reconciles retries with the board", async () => {
    const first = Promise.withResolvers<void>();
    const retry = Promise.withResolvers<void>();
    const pinWidget = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise);
    const { provider, snapshot } = boardProvider({ pinWidget });
    const preview = documentPreview("cv_pin_feedback", {
      viewId: "cv_pin_feedback",
      title: "Release status",
    });
    const options = { boardProvider: provider };
    const { host, show } = mountWidgetCard(preview, options, context());
    const button = pinButton(host)!;
    button.click();
    button.click();
    await waitFor(() => pinState(button, "Pinning…", true));
    expect(pinWidget).toHaveBeenCalledTimes(1);

    show({ ...preview, title: "Updated release status" }, options);
    expect(pinButton(host)).toBe(button);
    pinState(button, "Pinning…", true);
    expect(button.title).toBe("Pinning…");

    first.reject(new Error("Synthetic pin failure"));
    await waitFor(() => {
      pinState(button, "Pin to dashboard", false);
      expect(button.title).toBe(failure);
    });
    show({ ...preview, title: "Retained failure" }, options);
    expect(pinButton(host)).toBe(button);
    expect(button.title).toBe(failure);
    button.click();
    await waitFor(() => pinState(button, "Pinning…", true));
    expect(pinWidget).toHaveBeenLastCalledWith({
      docId: "cv_pin_feedback",
      name: "canvas-cv_pin_feedback",
      title: "Retained failure",
    });
    snapshot.set({ widgets: [{ name: "canvas-cv_pin_feedback" }] });
    retry.resolve();
    await waitFor(() => pinState(button, "Pinned", true));
    expect(button.hasAttribute("data-pinned")).toBe(true);

    snapshot.set({ widgets: [] });
    await waitFor(() => pinState(button, "Pin to dashboard", false));
    expect(button.hasAttribute("data-pinned")).toBe(false);
  });

  it("keeps pin failure feedback focused through title updates and clears it on membership changes without replaying its toast", async () => {
    const pending = Promise.withResolvers<void>();
    const { provider, snapshot } = boardProvider({ pinWidget: vi.fn(() => pending.promise) });
    const toasts = vi.spyOn(ToastService.prototype, "show").mockReturnValue(true);
    onTestFinished(() => toasts.mockRestore());
    const { host, set } = mountView(WidgetPinButton, {
      target: { board: provider, name: "widget", viewId: "view", mcpApp: false },
      title: "Synthetic chart",
    });
    const button = pinButton(host)!;
    button.focus();
    button.click();
    pending.reject(new Error("Synthetic pin failure"));
    await waitFor(() => expect(button.title).toBe(failure));
    expect(toasts).toHaveBeenCalledExactlyOnceWith({ severity: "error", message: failure });

    set({ title: "Updated chart" });
    expect(pinButton(host)).toBe(button);
    expect(button.title).toBe(failure);
    expect(toasts).toHaveBeenCalledTimes(1);

    snapshot.set({ widgets: [{ name: "widget" }] });
    await waitFor(() => expect(button.title).toBe("Pinned"));
    snapshot.set({ widgets: [] });
    await waitFor(() => expect(button.title).toBe("Pin to dashboard"));
    expect(toasts).toHaveBeenCalledTimes(1);
  });

  it("shares one snapshot subscription and membership scan across independently mounted pin buttons", () => {
    const pinWidget = vi.fn(async () => undefined);
    const first = boardProvider({ pinWidget });
    const second = boardProvider();
    const firstName = vi.fn();
    const secondName = vi.fn();
    const widgetRows = (count: number, read: () => void, pinned: boolean) =>
      Array.from({ length: count }, (_, index) => ({
        get name() {
          read();
          return pinned && index === 0 ? "wanted" : `widget-${index}`;
        },
      }));
    first.snapshot.set({ widgets: widgetRows(100, firstName, false) });
    second.snapshot.set({ widgets: widgetRows(200, secondName, true) });
    const track = (source: typeof first.snapshot) => {
      const subscribe = source.subscribe.bind(source);
      const active = new Set<() => void>();
      const subscriptions = vi.spyOn(source, "subscribe").mockImplementation((listener) => {
        active.add(listener);
        const stop = subscribe(listener);
        return () => {
          active.delete(listener);
          stop();
        };
      });
      onTestFinished(() => subscriptions.mockRestore());
      return { active, subscriptions };
    };
    const firstObserved = track(first.snapshot);
    const secondObserved = track(second.snapshot);
    const mounts = Array.from({ length: 12 }, (_, index) => {
      const board = index % 2 === 0 ? first.provider : second.provider;
      return mountView(WidgetPinButton, {
        target: { board, name: "wanted", viewId: "view", mcpApp: false },
      });
    });
    flush();
    expect(firstName).toHaveBeenCalledTimes(100);
    expect(secondName).toHaveBeenCalledTimes(200);
    expect(firstObserved.subscriptions).toHaveBeenCalledOnce();
    expect(secondObserved.subscriptions).toHaveBeenCalledOnce();
    expect(pinButton(mounts[0]!.host)?.disabled).toBe(false);
    expect(pinButton(mounts[1]!.host)?.disabled).toBe(true);

    first.snapshot.set({ widgets: widgetRows(1, firstName, true) });
    pinButton(mounts[0]!.host)!.click();
    expect(pinWidget).not.toHaveBeenCalled();
    expect(firstName).toHaveBeenCalledTimes(101);
    flush();
    expect(firstName).toHaveBeenCalledTimes(101);
    expect(secondName).toHaveBeenCalledTimes(200);
    expect(pinButton(mounts[0]!.host)?.disabled).toBe(true);

    mounts[0]!.unmount();
    flush();
    expect(firstObserved.active.size).toBe(1);
    for (const mounted of mounts.slice(1)) {
      mounted.unmount();
    }
    flush();
    expect(firstObserved.active.size).toBe(0);
    expect(secondObserved.active.size).toBe(0);
  });

  it("replaces a pin target while its previous board write is still pending", async () => {
    const pending = Promise.withResolvers<void>();
    const first = boardProvider({ pinWidget: vi.fn(() => pending.promise) });
    const nextPin = vi.fn(async () => undefined);
    const next = boardProvider({ pinWidget: nextPin });
    const { host, show } = mountWidgetCard(
      documentPreview("cv_first", { viewId: "cv_first" }),
      { boardProvider: first.provider },
      context(),
    );
    const previous = pinButton(host)!;
    previous.click();
    try {
      await waitFor(() => expect(previous.ariaLabel).toBe("Pinning…"));
      show(documentPreview("cv_next", { viewId: "cv_next" }), { boardProvider: next.provider });
      expect(pinButton(host)).not.toBe(previous);
      pinState(pinButton(host), "Pin to dashboard", false);
      pinButton(host)!.click();
      expect(nextPin).toHaveBeenCalledWith({ docId: "cv_next", name: "canvas-cv_next" });
    } finally {
      pending.resolve();
    }
  });

  it.each([
    [
      "external",
      documentPreview("cv_external", {
        viewId: "cv_external",
        url: "https://example.com/widget.html",
      }),
    ],
    ["mismatched", documentPreview("cv_other", { viewId: "cv_expected" })],
    ["strict", documentPreview("cv_strict", { viewId: "cv_strict", sandbox: "strict" })],
    ["MCP App", { ...canvasPreview, viewId: "cv_app", mcpApp: { viewId: "cv_app" } }],
  ] as const)("does not offer Canvas pinning for %s content", (_label, preview) => {
    const { provider } = boardProvider();
    const { host } = mountWidgetCard(
      preview,
      { boardProvider: provider, sessionKey, allowExternalEmbedUrls: true },
      context(),
    );
    expect(host.querySelector(".chat-tool-card__preview")).not.toBeNull();
    expect(pinButton(host)).toBeNull();
  });

  it("pins an MCP App using only its view identity", () => {
    const pinMcpApp = vi.fn(async () => undefined);
    const { provider } = boardProvider({ canPinMcpApps: true, pinMcpApp });
    const preview = {
      ...canvasPreview,
      title: "Weather",
      mcpApp: { viewId: " mcp-app-source ", serverName: "weather" },
    };
    const { host, show } = mountWidgetCard(preview, { boardProvider: provider, sessionKey });
    pinButton(host)?.click();
    expect(pinMcpApp).toHaveBeenCalledWith({
      viewId: "mcp-app-source",
      name: mcpAppWidgetNameForViewId("mcp-app-source"),
      title: "Weather",
    });

    const unsupported = { ...provider, canPinMcpApps: false } as BoardProvider;
    show(preview, { boardProvider: unsupported, sessionKey });
    expect(pinButton(host)).toBeNull();
    show(
      { ...preview, mcpApp: { ...preview.mcpApp, viewId: "   " } },
      { boardProvider: provider, sessionKey },
    );
    expect(pinButton(host)).toBeNull();
  });
});
