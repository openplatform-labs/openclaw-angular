import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ShellLayoutOwner } from "@ui/app/shell-layout-owner.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { FloatingHeaderActions } from "./floating-header-actions";
import { SettingsPage, SettingsPageHeader, SettingsWorkspace } from "./settings-page";
import { SettingsRow } from "./settings-row";
import { SettingsSection } from "./settings-section";
import { SettingsSectionHelp } from "./settings-section-help";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

@Component({
  imports: [
    FloatingHeaderActions,
    SettingsPage,
    SettingsPageHeader,
    SettingsRow,
    SettingsSection,
    SettingsSectionHelp,
    SettingsWorkspace,
  ],
  template: `
    <app-settings-page-header heading="Voice" [subtitle]="subtitle()" [stacked]="stacked()">
      <button data-page-action type="button">Add</button>
    </app-settings-page-header>
    <app-settings-workspace fillHeight>
      <app-settings-page [wide]="wide()" [busy]="busy()">
        <app-settings-section heading="Speech" description="About speech" [count]="0">
          <app-settings-section-help data-section-action section="Speech">
            <p>More</p>
          </app-settings-section-help>
          <p data-section-notice>Notice</p>
          <app-settings-row label="Row" />
          <p data-section-footer>Footer</p>
        </app-settings-section>
        <app-settings-section class="empty" />
      </app-settings-page>
    </app-settings-workspace>
    @if (actions()) {
      <app-floating-header-actions>
        <button type="button" class="floating-action">Refresh</button>
      </app-floating-header-actions>
    }
  `,
})
class Host {
  readonly subtitle = signal<string | undefined>("How it speaks");
  readonly stacked = signal(false);
  readonly wide = signal(false);
  readonly busy = signal(false);
  readonly actions = signal(true);
  readonly header = viewChild.required(SettingsPageHeader);
}

async function setup() {
  const fixture = TestBed.createComponent(Host);
  const main = document.createElement("main");
  main.className = "content";
  document.body.append(main);
  main.append(fixture.nativeElement);
  onTestFinished(() => main.remove());
  const owner = new ShellLayoutOwner();
  owner.contentRef(main);
  await fixture.whenStable();
  const find = (selector: string) => main.querySelector<HTMLElement>(selector)!;
  return { fixture, host: fixture.componentInstance, main, owner, find };
}

describe("a settings page", () => {
  it("tells the shell its width and where the header goes", async () => {
    const { fixture, host, main, find } = await setup();
    expect([...main.classList].toSorted()).toEqual([
      "content",
      "content--settings-page",
      "content--settings-workspace",
      "content--toolbar-header",
    ]);
    host.wide.set(true);
    host.stacked.set(true);
    host.busy.set(true);
    await fixture.whenStable();
    expect(main.classList).toContain("content--settings-wide");
    expect(main.classList).not.toContain("content--toolbar-header");
    expect(find(".settings-page--wide").getAttribute("aria-busy")).toBe("true");
    fixture.destroy();
    expect(main.className).toBe("content");
  });

  it("can put the focus on its title", async () => {
    const { fixture, host, find } = await setup();
    expect(find("h1").hasAttribute("tabindex")).toBe(false);
    host.header().focusHeading();
    expect(document.activeElement).toBe(find("h1"));
    host.subtitle.set(undefined);
    await fixture.whenStable();
    expect(find(".page-subtitle").matches(":empty")).toBe(true);
    fixture.destroy();
  });

  it("puts the parts of a section where they belong", async () => {
    const { fixture, find } = await setup();
    const section = find(".settings-section");
    expect([...section.children].map((child) => child.className || child.textContent)).toEqual([
      "settings-section__header",
      "Notice",
      "settings-group",
      "Footer",
    ]);
    expect(find(".settings-count").textContent).toBe("0");
    expect(find(".settings-group .settings-row__title").textContent.trim()).toBe("Row");
    expect(find(".settings-section__actions").childElementCount).toBe(1);
    expect(find(".empty .settings-group").matches(":empty")).toBe(true);
    expect(find(".empty .settings-section__heading").matches(":empty")).toBe(true);
    expect(find(".empty .settings-section__desc").matches(":empty")).toBe(true);
    expect(find(".empty .settings-section__actions").matches(":empty")).toBe(true);
    fixture.destroy();
  });

  it("names the help of a section and opens it", async () => {
    const { fixture, find } = await setup();
    const button = find(".settings-section__help-button");
    expect(button.getAttribute("aria-label")).toContain("Speech");
    button.click();
    await fixture.whenStable();
    expect(find(".settings-section__help-panel").textContent).toBe("More");
    fixture.destroy();
  });
});

describe("actions that float into the header", () => {
  it("move there with their elements, back, and leave with the page", async () => {
    const { fixture, host, main, owner, find } = await setup();
    const slot = document.createElement("div");
    document.body.append(slot);
    onTestFinished(() => slot.remove());
    const button = find(".floating-action");
    expect(main.contains(button)).toBe(true);
    const release = owner.registerHeaderActions(slot);
    await fixture.whenStable();
    expect(slot.contains(button)).toBe(true);
    release();
    await fixture.whenStable();
    expect(find(".floating-action")).toBe(button);
    owner.registerHeaderActions(slot);
    await fixture.whenStable();
    expect(slot.contains(button)).toBe(true);
    host.actions.set(false);
    await fixture.whenStable();
    expect(slot.childElementCount).toBe(0);
    fixture.destroy();
  });
});
