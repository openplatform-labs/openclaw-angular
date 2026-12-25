import { effect } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom, openModals, press } from "../../../shared/dialogs/testing/dialog-dom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { drawPluginView, openPluginPage } from "../detail/testing/mount-plugin-view";
import { loadPluginsRouteData } from "../state/route";
import {
  createInspectResult,
  createPlugin,
  createPluginsRouteLocation,
  createResult,
} from "../state/testing/plugin-fixtures";
import { PluginAccountSignIn } from "./account-sign-in";

let dom: ReturnType<typeof installDialogDom>;

beforeEach(async () => {
  await i18n.setLocale("en");
  dom = installDialogDom();
  vi.spyOn(window, "open").mockReturnValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  dom.restore();
});

/** An enabled plugin with an account that is signed out, and the dialog of its page. */
async function mount(answers: Record<string, () => unknown> = {}) {
  const opened = openPluginPage({
    url: "/settings/plugins/workboard",
    list: createResult(createPlugin({ enabled: true, state: "enabled" })),
    answers: {
      "plugins.inspect": () =>
        createInspectResult({ mcpAuth: [{ serverName: "server", state: "unauthenticated" }] }),
      "mcp.authLogin": () => ({ done: false, status: "running" }),
      "wizard.cancel": () => ({ status: "cancelled" }),
      "wizard.status": () => ({ status: "running" }),
      ...answers,
    },
  });
  drawPluginView(PluginAccountSignIn, opened, { page: opened.page });
  await waitForSettled(() =>
    expect(opened.page.read().detail?.inspection?.mcpAuth).toHaveLength(1),
  );
  const { context, page, request } = opened;
  const wait = (assertion: () => void) =>
    vi.waitFor(async () => {
      flush();
      await dom.completeFrames();
      assertion();
    });
  return {
    ...opened,
    wait,
    calls: (method: string) => request.mock.calls.filter(([name]) => name === method),
    visit: (url: string) =>
      page.setRoute(
        loadPluginsRouteData(
          context,
          createPluginsRouteLocation(url),
          new AbortController().signal,
        ),
        "settings",
      ),
    async open() {
      void page.mcpLogin.start("server");
      await wait(() => expect(openModals()).toHaveLength(1));
    },
  };
}

describe("signing in to an account of a plugin", () => {
  it("stays closed until it is asked for, and shows the picture of the plugin", async () => {
    const view = await mount({ "wizard.next": () => new Promise(() => {}) });
    expect(openModals()).toHaveLength(0);
    await view.open();
    const tile = document.querySelector("app-plugin-art-tile");
    expect(tile?.getAttribute("data-plugin-icon-id")).toBe("workboard");
    expect(view.calls("mcp.authLogin")).toHaveLength(1);
  });

  it("ends with Escape and tells the gateway", async () => {
    const view = await mount({ "wizard.next": () => new Promise(() => {}) });
    await view.open();
    press("Escape", document.querySelector("dialog")!);
    await view.wait(() => expect(openModals()).toHaveLength(0));
    expect(view.calls("wizard.cancel").length).toBeGreaterThan(0);
    expect(view.page.mcpLogin.busy).toBe(false);
  });

  it("gives the focus back to its button, which was off while the dialog was open", async () => {
    const view = await mount({ "wizard.next": () => new Promise(() => {}) });
    const button = document.body.appendChild(document.createElement("button"));
    TestBed.runInInjectionContext(() =>
      effect(() => {
        button.disabled = view.page.mcpLogin.busy;
        if (button.disabled) {
          // A browser takes the focus from a button that is switched off.
          button.blur();
        }
      }),
    );
    flush();
    button.focus();
    await view.open();
    expect(button.disabled).toBe(true);
    press("Escape", document.querySelector("dialog")!);
    await view.wait(() => expect(document.activeElement).toBe(button));
    expect(openModals()).toHaveLength(0);
  });

  it.each(["navigation", "reconnect"])(
    "is cancelled by a %s, and a late answer opens nothing",
    async (change) => {
      const admission = createDeferred<unknown>();
      const view = await mount({ "mcp.authLogin": () => admission.promise });
      await view.open();
      const { sessionId } = view.calls("mcp.authLogin")[0]![1] as { sessionId: string };
      if (change === "navigation") {
        view.visit("/settings/plugins");
      } else {
        const { client, hello } = view.source.gateway.snapshot;
        view.source.emit(client, false, { hello });
        view.source.emit(client, true, { hello });
      }
      await view.wait(() =>
        expect(view.request).toHaveBeenCalledWith(
          "wizard.cancel",
          { sessionId, closeInput: true },
          expect.anything(),
        ),
      );
      await view.wait(() => expect(openModals()).toHaveLength(0));
      admission.resolve({ done: false, status: "running" });
      await view.wait(() => expect(view.calls("wizard.cancel")).toHaveLength(2));
      expect(view.calls("wizard.next")).toHaveLength(0);
      expect(openModals()).toHaveLength(0);
    },
  );
});
