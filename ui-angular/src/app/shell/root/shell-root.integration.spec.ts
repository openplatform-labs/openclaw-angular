import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { SidebarAttentionStoreOwner } from "@ui/components/sidebar-attention-store.ts";
import { startApp } from "../../core/bootstrap/testing/startup-app";
import { RouteOutlet } from "../outlet/route-outlet.component";
import { ReadinessService } from "./readiness.service";
import { ShellRegistration } from "./shell-registration.service";
import { ShellRootService } from "./shell-root.service";

/** The smallest root and shell in one. */
@Component({
  selector: "test-root",
  imports: [RouteOutlet],
  template: `<main tabindex="-1"><openclaw-router-outlet /></main>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Root {
  readonly outlet = viewChild.required(RouteOutlet);
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    inject(ReadinessService).connect(this.#element);
    const { outlet } = this;
    inject(ShellRegistration).mount({
      element: this.#element,
      get routeOutlet() {
        return outlet().element;
      },
      readiness: {
        activeSessionKey: "",
        navigationVisible: false,
        terminalActivationReady: false,
        get pageSettled() {
          return outlet().settled();
        },
      },
    });
  }
}

afterEach(() => document.body.replaceChildren());

async function startShell() {
  const { runtime, context } = startApp("/cron");
  const root = TestBed.inject(ShellRootService);
  expect(root.view()).toEqual({ kind: "shell" });
  const fixture = TestBed.createComponent(Root);
  document.body.append(fixture.nativeElement);
  fixture.autoDetectChanges();
  expect(await root.start()).toBe(true);
  await vi.waitFor(() => expect(runtime.gateway.snapshot.phase).toBe("connected"));
  expect(root.view()).toEqual({ kind: "shell" });
  return { context, fixture };
}

it("runs the pages of the real application behind the outlet", async () => {
  const { context, fixture } = await startShell();
  const outlet = fixture.componentInstance.outlet();
  expect(context.routeOutlet).toBe(outlet.element);
  await vi.waitFor(() => expect(outlet.view()).toEqual({ kind: "page", error: null }));
  expect(await context.routeOutlet?.settlePresentation()).toBe(true);
  void window.openclawControlUi;
  await vi.waitFor(() =>
    expect(window.openclawControlUi?.snapshot()).toMatchObject({
      booted: true,
      gatewayPhase: "connected",
      routeReady: true,
      ready: true,
    }),
  );

  await context.navigateAndWait("sessions");
  expect(context.router.getState().matches[0]?.routeId).toBe("sessions");
  expect(await context.routeOutlet?.settlePresentation()).toBe(true);
  expect(outlet.element.children).toHaveLength(1);

  fixture.destroy();
  expect(context.routeOutlet).toBeUndefined();
  expect(Object.getOwnPropertyDescriptor(window, "openclawControlUi")).toBeUndefined();
});

// ui/src reads parameter properties in class fields. That needs useDefineForClassFields: false,
// as in the root tsconfig.json, also in builders/repo-sources-plugin.mjs.
it("fills the inbox of the sidebar with the real store of ui/src", async () => {
  const { context, fixture } = await startShell();
  const mentions = await TestBed.inject(ShellRegistration).activateAttention();
  expect(mentions).toBe(context.sidebarAttention.activate(SidebarAttentionStoreOwner));
  fixture.destroy();
});
