import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Type,
} from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { ShellFrame } from "../frame/shell-frame";
import { mountFrame } from "../frame/testing/frame-fixture";
import { LazySettingsFeedback } from "./lazy-settings-feedback";
import { LazySettingsSidebar } from "./lazy-settings-sidebar";
import { SettingsSidebarFallback } from "./settings-sidebar-fallback";
import type { SettingsSidebarProps } from "./settings-sidebar-props";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

describe("what stands in while the navigation loads", () => {
  let fixture: ComponentFixture<SettingsSidebarFallback>;
  let element: HTMLElement;
  const props = {
    activeRouteId: "appearance",
    connectionStatus: null,
    canAdmin: true,
    onExit: vi.fn(),
  } as const satisfies SettingsSidebarProps;

  function show(sidebarProps: SettingsSidebarProps, failed = false) {
    fixture.componentRef.setInput("sidebarProps", sidebarProps);
    fixture.componentRef.setInput("failed", failed);
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(SettingsSidebarFallback);
    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) {
      throw new Error("The fallback has no element.");
    }
    element = root;
    props.onExit.mockClear();
  });

  it("has as many rows as the navigation, and can be left", () => {
    show(props);
    const rows = () => element.querySelectorAll(".settings-sidebar__loading-item").length;
    const admin = rows();
    expect(admin).toBeGreaterThan(10);
    expect(element.querySelector('[role="status"]')?.getAttribute("aria-busy")).toBe("true");
    show({ ...props, canAdmin: false });
    expect(rows()).toBeLessThan(admin);
    element.querySelector<HTMLElement>(".settings-sidebar__back")?.click();
    expect(props.onExit).toHaveBeenCalledOnce();
  });

  it.each([undefined, "embed-list", "embed-page"] as const)(
    "offers another try when that failed (%s)",
    (presentation) => {
      const retry = vi.fn();
      fixture.componentInstance.retry.subscribe(retry);
      show({ ...props, presentation }, true);
      const alert = element.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain("Settings navigation could not load.");
      const buttons = [...element.querySelectorAll("button")];
      buttons.find((button) => button.textContent?.trim() === "Retry")?.click();
      expect(retry).toHaveBeenCalledOnce();
      if (presentation) {
        expect(element.querySelector("h1")?.textContent).toBe(
          presentation === "embed-list" ? "Settings" : "Appearance",
        );
      }
    },
  );
});

/** A part of the shell, with the frame of an application that shows a settings page. */
async function mountPart<T>(part: Type<T>, inputs: Record<string, unknown> = {}) {
  const page = await mountFrame("/settings/appearance", {
    handlers: {
      "config.get": () => ({ config: {}, hash: "saved", raw: "{}", valid: true, issues: [] }),
      "config.schema": () => ({ schema: { type: "object" }, uiHints: {}, version: "1" }),
    },
  });
  await page.connect();
  const injector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: page.frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const component = createComponent(part, { environmentInjector: injector });
  for (const [name, value] of Object.entries(inputs)) {
    component.setInput(name, value);
  }
  page.frame.element.append(component.location.nativeElement);
  TestBed.inject(ApplicationRef).attachView(component.hostView);
  onTestFinished(() => component.destroy());
  await page.fixture.whenStable();
  return page;
}

describe("the parts of the shell", () => {
  it("binds the navigation to the shell and its address", async () => {
    const exit = vi.fn();
    const { frame, find, fixture } = await mountPart(LazySettingsSidebar, {
      sidebarProps: {
        activeRouteId: "appearance",
        connectionStatus: null,
        canAdmin: true,
        onExit: exit,
      } satisfies SettingsSidebarProps,
    });
    await vi.waitFor(() => find("app-settings-sidebar"));
    await fixture.whenStable();
    const link = find('.settings-sidebar__item[href="/settings/channels"]');
    const navigate = vi.spyOn(frame.shellNavigation, "navigate").mockImplementation(() => {});
    link.click();
    expect(navigate).toHaveBeenCalledWith("channels", undefined);
    find(".settings-sidebar__back").click();
    expect(exit).toHaveBeenCalledOnce();

    const input = find("cds-search").shadowRoot?.querySelector("input");
    if (!input) {
      throw new Error("The search field is missing.");
    }
    input.value = "zzzz";
    input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    await fixture.whenStable();
    expect(frame.settingsSearchQuery).toBe("zzzz");
    await vi.waitFor(
      () =>
        expect(find(".settings-sidebar").textContent).toContain("No settings match your search."),
      4_000,
    );
    find(".settings-sidebar__empty button").click();
    expect(frame.settingsSearchQuery).toBe("");
  });

  it("shows the save state below the page", async () => {
    const { find, fixture, context } = await mountPart(LazySettingsFeedback);
    await vi.waitFor(() => find("openclaw-settings-save-indicator"));
    expect(find("openclaw-settings-save-indicator").textContent?.trim()).toBe("");
    expect(find("app-lazy-settings-feedback").classList).toContain("settings-save-status");
    Object.assign(context.runtimeConfig.state, { configSaving: true });
    await context.runtimeConfig.ensureSchemaLoaded();
    await fixture.whenStable();
    await vi.waitFor(() =>
      expect(find("openclaw-settings-save-indicator").textContent?.trim()).toBe("Saving…"),
    );
  });
});
