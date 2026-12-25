import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { MCP_APP_VIEW_EXPIRED_EVENT } from "@ui/components/mcp-app-security.ts";
import { createMcpAppView } from "@ui/components/mcp-app-view-owner.ts";
import { UserFacingError } from "@ui/lib/connection-error.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createFakeViewOwner, loadedView } from "../testing/fake-view-owner";
import { createMcpAppContext } from "../testing/mcp-app-context";
import { LazyMcpAppView } from "./lazy-mcp-app-view";
import { McpAppView } from "./mcp-app-view";
import { MCP_APP_VIEW } from "./mcp-app-view.token";
import { MCP_APP_VIEW_OWNER } from "./mcp-app-view-owner";

@Component({
  imports: [LazyMcpAppView],
  template: `
    <app-lazy-mcp-app-view
      #app
      viewClass="board-widget__mcp-app-view"
      subtitle="Parts"
      [view]="{ sessionKey: 'agent:main:one', viewId: viewId(), surface: 'board' }"
      (expired)="expired()"
    >
      Loading the app
    </app-lazy-mcp-app-view>
    <output>{{ app.element()?.viewId }}</output>
  `,
})
class Page {
  readonly viewId = signal("view-one");
  readonly expired = vi.fn();
}

beforeEach(() => document.body.replaceChildren());

async function setup(providers: unknown[]) {
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: createMcpAppContext(vi.fn()).context },
      ...providers,
    ],
  });
  const fixture = TestBed.createComponent(Page);
  document.body.append(fixture.nativeElement);
  return { fixture, page: fixture.nativeElement as HTMLElement };
}

it("loads what runs an app, with the MCP packages", async () => {
  await setup([]);
  await expect(TestBed.inject(MCP_APP_VIEW).preload()).resolves.toBeUndefined();
  expect(TestBed.inject(MCP_APP_VIEW_OWNER)).toBe(createMcpAppView);
});

it("says in the place of the app that its code did not load, and tries again", async () => {
  const load = vi.fn();
  const failure = { error: new UserFacingError("The view is gone"), stale: false };
  const { fixture, page } = await setup([
    {
      provide: MCP_APP_VIEW,
      useValue: {
        component: signal(undefined),
        failure: signal(failure),
        load,
        preload: () => Promise.reject(failure.error),
      },
    },
  ]);
  await fixture.whenStable();
  expect(page.querySelector('[role="alert"]')).not.toBeNull();
  expect(page.textContent).toContain("Parts");
  expect(page.textContent).toContain("The view is gone");
  expect(page.textContent).not.toContain("Loading the app");
  expect(page.querySelector("mcp-app-view")).toBeNull();
  [...page.querySelectorAll("button")]
    .find((button) => button.textContent?.trim() === "Retry")!
    .click();
  expect(load).toHaveBeenCalledOnce();
});

it("shows the app with the class and hands out its element", async () => {
  const { fixture, page } = await setup([
    { provide: MCP_APP_VIEW, useValue: loadedView(McpAppView) },
    { provide: MCP_APP_VIEW_OWNER, useValue: createFakeViewOwner().create },
  ]);
  await fixture.whenStable();
  const view = page.querySelector("mcp-app-view")!;
  expect(view.classList).toContain("board-widget__mcp-app-view");
  expect(view).toMatchObject({ viewId: "view-one", surface: "board" });
  expect(page.querySelector("output")!.textContent).toBe("view-one");
  fixture.componentInstance.viewId.set("view-two");
  await fixture.whenStable();
  expect(page.querySelector("mcp-app-view")).toBe(view);
  expect(view.viewId).toBe("view-two");
  view.dispatchEvent(new CustomEvent(MCP_APP_VIEW_EXPIRED_EVENT, { bubbles: true }));
  expect(fixture.componentInstance.expired).toHaveBeenCalledOnce();
});
