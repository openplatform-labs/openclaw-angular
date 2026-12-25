import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { PluginsHubHeader } from "./plugins-hub-header";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const ALL = ["plugins", "skills", "skill-workshop", "templates"] as const;

@Component({
  imports: [PluginsHubHeader],
  template: `
    @for (tab of [active()]; track tab) {
      <app-plugins-hub-header [active]="tab" [tabs]="tabs()" (tabSelect)="select($event)">
        <button data-header-action type="button">Filter plugins</button>
        <button data-header-action type="button" (click)="settings()">Manage plugins</button>
      </app-plugins-hub-header>
    }
  `,
})
class Host {
  readonly active = signal<PluginsHubTab>("plugins");
  readonly tabs = signal<readonly PluginsHubTab[]>([]);
  readonly settings = vi.fn();
  readonly select = vi.fn((tab: PluginsHubTab) => this.active.set(tab));
}

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

async function mount(tabs: readonly PluginsHubTab[] = []) {
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.componentInstance.tabs.set(tabs);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  return {
    root,
    host: fixture.componentInstance,
    settle: () => fixture.whenStable(),
    heading: () => root.querySelector("h1")?.textContent?.trim(),
    tabs: () => [...root.querySelectorAll("cds-tab")],
    selected: () =>
      [...root.querySelectorAll("cds-tab")].filter((tab) => tab.selected).map(({ id }) => id),
  };
}

it("leaves the four pages to the sidebar outside the native apps", async () => {
  const view = await mount();
  expect(view.heading()).toBe("Plugins");
  expect(view.tabs()).toEqual([]);
  const buttons = [...view.root.querySelectorAll("button")];
  expect(buttons.map((button) => button.textContent)).toEqual(["Filter plugins", "Manage plugins"]);
  buttons[1]!.click();
  expect(view.host.settings).toHaveBeenCalledOnce();
});

it("shows the tabs, the heading and the help of the current page", async () => {
  const view = await mount(ALL);
  expect(view.tabs().map((tab) => tab.textContent?.trim())).toEqual([
    "Plugins",
    "Skills",
    "Skill workshop",
    "Templates",
  ]);
  expect(view.tabs()[0]!.id).toBe("plugins-tab-plugins");
  view.tabs()[1]!.click();
  await view.settle();
  expect(view.host.select).toHaveBeenCalledExactlyOnceWith("skills");
  expect(view.heading()).toBe("Skills");
  expect(view.selected()).toEqual(["plugins-tab-skills"]);
  expect(
    [...view.root.querySelectorAll("a, cds-link")].map((link) => link.getAttribute("href")),
  ).toContain("https://docs.openclaw.ai/tools/skills");
});
