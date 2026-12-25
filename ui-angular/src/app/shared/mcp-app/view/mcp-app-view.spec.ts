import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { McpAppViewElement, McpAppViewProps } from "@ui/components/mcp-app-view-types.ts";
import { findMcpAppUnmountTargets } from "@ui/components/mcp-app-unmount.ts";
import { UserFacingError } from "@ui/lib/connection-error.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { createFakeViewOwner } from "../testing/fake-view-owner";
import { createMcpAppContext } from "../testing/mcp-app-context";
import { McpAppView } from "./mcp-app-view";
import { MCP_APP_VIEW_OWNER } from "./mcp-app-view-owner";

prepareJsdomForCarbon();

@Component({
  imports: [McpAppView],
  template: `
    @if (shown()) {
      <mcp-app-view
        sessionKey="agent:main:one"
        title="Parts"
        [viewId]="viewId()"
        [displayMode]="displayMode()"
        [surface]="surface()"
        [onRelaunch]="onRelaunch()"
        [relaunching]="relaunching()"
        [fillContainer]="fill()"
      />
    }
  `,
})
class Page {
  readonly shown = signal(true);
  readonly viewId = signal("view-one");
  readonly displayMode = signal<McpAppViewProps["displayMode"]>("inline");
  readonly surface = signal<McpAppViewProps["surface"]>("conversation");
  readonly onRelaunch = signal<(() => void) | undefined>(undefined);
  readonly relaunching = signal(false);
  readonly fill = signal(false);
}

describe("McpAppView", () => {
  const setup = async () => {
    const application = createMcpAppContext(vi.fn());
    const owner = createFakeViewOwner();
    TestBed.configureTestingModule({
      providers: [
        { provide: APPLICATION_CONTEXT, useValue: application.context },
        { provide: MCP_APP_VIEW_OWNER, useValue: owner.create },
      ],
    });
    const fixture = TestBed.createComponent(Page);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const view = page.querySelector<McpAppViewElement>("mcp-app-view")!;
    const button = (text: string) =>
      [...page.querySelectorAll("button")].find((item) => item.textContent?.trim() === text);
    return {
      ...application,
      ...owner,
      fixture,
      page,
      view,
      button,
      state: fixture.componentInstance,
    };
  };

  beforeEach(() => document.body.replaceChildren());

  it("gives the owner the place for the frame, then starts it, and disposes it at the end", async () => {
    const { calls, view, fixture, state } = await setup();
    expect(calls).toEqual(["mount mount", "start", "inputs view-one"]);
    expect(view.querySelector("iframe")?.title).toBe("Parts");
    state.shown.set(false);
    await fixture.whenStable();
    expect(calls.at(-1)).toBe("dispose");
  });

  it("has the properties of the element in ui/src, which hold until the input changes", async () => {
    const { calls, view, fixture, state } = await setup();
    expect(view).toMatchObject({
      sessionKey: "agent:main:one",
      agentId: "",
      viewId: "view-one",
      height: 600,
      fillContainer: false,
      surface: "conversation",
      title: "Parts",
      displayMode: "inline",
      sidebar: false,
    });
    view.displayMode = "fullscreen";
    await expect(view.updateComplete).resolves.toBe(true);
    expect(view.getAttribute("display-mode")).toBe("fullscreen");
    expect(calls.filter((call) => call.startsWith("inputs"))).not.toHaveLength(1);
    state.fill.set(true);
    await fixture.whenStable();
    expect(view.displayMode).toBe("fullscreen");
    expect(view.hasAttribute("fill-container")).toBe(true);
    state.viewId.set("view-two");
    await fixture.whenStable();
    expect(view.viewId).toBe("view-two");
    expect(calls.at(-1)).toBe("inputs view-two");
  });

  it("leaves the full screen with its button, except in the side panel", async () => {
    const { view, fixture, state, button } = await setup();
    state.displayMode.set("fullscreen");
    await fixture.whenStable();
    view.sidebar = true;
    await fixture.whenStable();
    expect(button("Close")).toBeUndefined();
    view.sidebar = false;
    await fixture.whenStable();
    button("Close")!.click();
    await fixture.whenStable();
    expect(view.displayMode).toBe("inline");
    expect(button("Close")).toBeUndefined();
  });

  it("stands in the side panel until that lets it go", async () => {
    const { view, fixture } = await setup();
    const target = document.createElement("div");
    document.body.append(target);
    const leave = view.presentInSidebar(target);
    expect(view.hasAttribute("data-sidebar-ready")).toBe(true);
    expect(view.displayMode).toBe("fullscreen");
    leave();
    await fixture.whenStable();
    expect(view.hasAttribute("data-sidebar-ready")).toBe(false);
    expect(view.getAttribute("display-mode")).toBe("inline");
  });

  it("offers to start an ended app again, and says when only a message helps", async () => {
    const { owners, fixture, page, state, button } = await setup();
    const relaunch = vi.fn();
    owners[0]!.set({ inactive: "ended", error: new Error("expired") });
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')?.textContent).toContain(
      "Send a message to interact again.",
    );
    expect(button("Relaunch")).toBeUndefined();
    state.onRelaunch.set(relaunch);
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')?.textContent).toContain("session ended");
    expect(page.querySelector(".error")).toBeNull();
    button("Relaunch")!.click();
    expect(relaunch).toHaveBeenCalledOnce();
    state.relaunching.set(true);
    await fixture.whenStable();
    expect(button("Relaunch")!.disabled).toBe(true);
    state.surface.set("board");
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')).toBeNull();
  });

  it("shows an error in place of the app and tries again while it is connected", async () => {
    const { owners, calls, fixture, page, patch, button } = await setup();
    owners[0]!.set({ inactive: null, error: new UserFacingError("The sandbox is closed") });
    await fixture.whenStable();
    expect(page.querySelector(".error")?.textContent).toContain(
      "This app couldn’t load. Try again. The sandbox is closed",
    );
    patch({ phase: "reconnecting" });
    await fixture.whenStable();
    expect(button("Try again")!.disabled).toBe(true);
    patch({ phase: "connected" });
    await fixture.whenStable();
    button("Try again")!.click();
    expect(calls.at(-1)).toBe('setup {"viewId":"view-one"}');
  });

  it("is asked to save its state before it leaves", async () => {
    const { calls, view, page, fixture, state } = await setup();
    const [target] = findMcpAppUnmountTargets([page]);
    expect(target).toBe(view);
    await target!.teardown();
    target!.restartAfterTeardown();
    expect(calls.slice(-2)).toEqual(["teardown", "restart"]);
    state.shown.set(false);
    await fixture.whenStable();
    expect(findMcpAppUnmountTargets([document])).toEqual([]);
  });
});
