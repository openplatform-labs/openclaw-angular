import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import type {
  ControlUiReplacement,
  ControlUiSurface,
  ControlUiSurfaceProps,
  ControlUiViewContext,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createInertViewHost } from "@ui/plugins/control-ui-view.test-support.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { startApp } from "../../../core/bootstrap/testing/startup-app";
import { AppShell } from "../../../shell/app-shell.component";
import { stubLayout } from "../../../shell/frame/testing/frame-fixture";
import { mountSidebar } from "../../../shell/sidebar/frame/testing/sidebar-frame-fixture";
import { page, row } from "../../../shell/sidebar/session-data/testing/sidebar-fixture";

/** Lets a plugin replace parts of the application, as if the person had chosen it. */
function replaceSurfaces({ plugins }: ApplicationContext) {
  const lifetime = new AbortController();
  onTestFinished(() => lifetime.abort());
  const host = createInertViewHost(lifetime.signal);
  const chosen = new Map<ControlUiSurface, unknown>();
  vi.spyOn(plugins, "selectedReplacement").mockImplementation(
    (surface) => chosen.get(surface) as never,
  );
  return <S extends ControlUiSurface>(surface: S, mount?: ControlUiReplacement<S>["mount"]) => {
    if (mount) {
      chosen.set(surface, {
        key: `fixture/${surface}`,
        pluginId: "fixture",
        signal: lifetime.signal,
        host,
        value: { id: surface, label: surface, surface, mount },
      });
    } else {
      chosen.delete(surface);
    }
    plugins.selectReplacement(surface, null);
  };
}

it("moves the shell into a workspace and back, and leaves the plugin pages alone", async () => {
  const app = startApp("/plugins", {
    handlers: {
      "sessions.list": () => page([]),
      "sessions.subscribe": () => ({ subscribed: true }),
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main", name: "Main" }],
      }),
    },
  });
  stubLayout();
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: false }),
  );
  const fixture = TestBed.createComponent(AppShell);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => element.remove());
  fixture.autoDetectChanges();
  await app.connect();
  const find = (selector: string) => element.querySelector<HTMLElement>(selector);
  await vi.waitFor(() => expect(find("openclaw-app-sidebar aside")).not.toBeNull());
  const shell = find(".shell");
  const sidebar = find("openclaw-app-sidebar");
  const go = (url: string) => TestBed.inject(Router).navigateByUrl(url);
  const expectBuiltIn = () =>
    vi.waitFor(() => {
      expect(find("openclaw-plugin-view")).toBeNull();
      expect(find(".shell")).toBe(shell);
      expect(find("openclaw-app-sidebar")).toBe(sidebar);
    });
  const replace = replaceSurfaces(app.context);

  const seen: ControlUiViewContext<ControlUiSurfaceProps["workspace"]>[] = [];
  replace("workspace", (container, view) => {
    seen.push(view);
    container.dataset["delegatedWorkspace"] = "";
    const dispose = view.mountDefault(container);
    return { dispose, update: (next) => void seen.push(next) };
  });
  await expectBuiltIn();
  expect(seen).toHaveLength(0);

  await go("/usage");
  await vi.waitFor(() =>
    expect(find("[data-delegated-workspace]")?.querySelector(".shell")).toBe(shell),
  );
  expect(find("openclaw-app-sidebar")).toBe(sidebar);
  expect(seen.at(-1)?.props).toMatchObject({ agentId: "main", routeId: "usage" });
  await go("/systems");
  await vi.waitFor(() => expect(seen.at(-1)?.props.routeId).toBe("systems"));
  expect(find("[data-delegated-workspace] .shell")).toBe(shell);

  await go("/plugins");
  await expectBuiltIn();

  await go("/usage");
  await vi.waitFor(() => expect(find("[data-delegated-workspace]")).not.toBeNull());
  replace("workspace", (container) => void (container.innerHTML = "<h1>Custom workspace</h1>"));
  await vi.waitFor(() => expect(find("h1")?.textContent).toBe("Custom workspace"));
  expect(find(".shell")).toBeNull();
  replace("workspace");
  await expectBuiltIn();
}, 20_000);

it("gives a plugin the sessions of the sidebar and tells it when the navigation is off screen", async () => {
  const { context, all, get, until, update } = await mountSidebar({
    rows: () => [row("Release notes")],
  });
  const list = ".sidebar-session-content";
  await until(() => expect(get(list).textContent).toContain("Release notes"));
  const seen: ControlUiViewContext<ControlUiSurfaceProps["session-list"]>[] = [];
  const dispose = vi.fn();
  replaceSurfaces(context)("session-list", (container, view) => {
    seen.push(view);
    container.textContent = "Sessions of a plugin";
    return { dispose, update: (next) => void seen.push(next) };
  });
  await until(() => expect(get(list).textContent).toBe("Sessions of a plugin"));
  expect(seen.at(-1)?.props).toMatchObject({
    sessionKey: "agent:main:main",
    agentId: "main",
    sessions: [{ label: "Release notes" }],
  });
  // The rest of the sidebar is not theirs.
  expect(all(".sidebar-rail")).toHaveLength(1);
  await update({ navigationVisible: false });
  await until(() => expect(seen.at(-1)?.presented).toBe(false));
  await update({ navigationVisible: true });
  await until(() => expect(seen.at(-1)?.presented).toBe(true));
  expect(get(list).textContent).toBe("Sessions of a plugin");
  expect(dispose).not.toHaveBeenCalled();
});
