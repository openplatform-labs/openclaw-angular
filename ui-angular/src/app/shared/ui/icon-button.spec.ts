import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Button } from "./button";
import { IconButton } from "./icon-button";
import { iconFor } from "./icons";
import { RefreshButton } from "./refresh-button";

@Component({
  imports: [Button, IconButton, RefreshButton],
  template: `
    <button
      appIconButton
      class="icon"
      aria-haspopup="menu"
      [label]="label()"
      [icon]="icon"
      [tooltip]="tooltip()"
      [pressed]="pressed()"
      [busy]="busy()"
      [disabled]="busy()"
      (click)="clicks.push('icon')"
    ></button>
    <button appIconButton class="own" label="Own"><b>x</b></button>
    <app-refresh-button label="Refresh" [busy]="busy()" (refresh)="clicks.push('refresh')" />
    <button appButton class="text" type="button" [busy]="busy()" (click)="clicks.push('text')">
      Save
    </button>
  `,
})
class Host {
  readonly icon = iconFor("copy");
  readonly label = signal("Open file");
  readonly tooltip = signal<string | false | undefined>(undefined);
  readonly pressed = signal<boolean | undefined>(undefined);
  readonly busy = signal(false);
  readonly clicks: string[] = [];
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const host = fixture.nativeElement as HTMLElement;
  return {
    host: fixture.componentInstance,
    find: (selector: string) => host.querySelector<HTMLButtonElement>(selector)!,
  };
}

describe("buttons", () => {
  it("gives a refresh button the focus back that it had before it was busy", () => {
    const { host, find } = mount();
    const button = find("app-refresh-button button");
    document.body.append(button.closest("app-refresh-button")!.parentElement!);
    const other = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => other.remove());
    const work = (during: () => void) => {
      host.busy.set(true);
      TestBed.tick();
      expect(button.disabled).toBe(true);
      // As browsers do. jsdom leaves the focus on a disabled button.
      if (document.activeElement === button) button.blur();
      during();
      host.busy.set(false);
      TestBed.tick();
    };
    button.focus();
    work(() => undefined);
    expect(document.activeElement).toBe(button);
    work(() => other.focus());
    expect(document.activeElement).toBe(other);
    other.blur();
    work(() => undefined);
    expect(document.activeElement).toBe(document.body);
  });

  it("names an icon button and uses the name as its tooltip", () => {
    const { host, find } = mount();
    const button = find(".icon");
    expect(button.type).toBe("button");
    expect(button.getAttribute("aria-label")).toBe("Open file");
    expect(button.title).toBe("Open file");
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");

    host.tooltip.set("Open file (F)");
    TestBed.tick();
    expect(button.title).toBe("Open file (F)");
    host.tooltip.set(false);
    TestBed.tick();
    expect(button.hasAttribute("title")).toBe(false);
    expect(find(".own b")).not.toBeNull();
  });

  it("is a toggle button only when it has a state", () => {
    const { host, find } = mount();
    expect(find(".icon").hasAttribute("aria-pressed")).toBe(false);
    host.pressed.set(false);
    TestBed.tick();
    expect(find(".icon").getAttribute("aria-pressed")).toBe("false");
    host.pressed.set(true);
    TestBed.tick();
    expect(find(".icon").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the same buttons while busy and refuses clicks", () => {
    const { host, find } = mount();
    const selectors = [".icon", "app-refresh-button button", ".text"];
    const buttons = selectors.map(find);
    for (const button of buttons) button.click();
    expect(host.clicks).toEqual(["icon", "refresh", "text"]);

    host.busy.set(true);
    TestBed.tick();
    expect(selectors.map(find)).toEqual(buttons);
    for (const button of buttons) {
      expect(button.getAttribute("aria-busy")).toBe("true");
      button.click();
    }
    expect(host.clicks).toHaveLength(3);
    expect(find(".text").disabled).toBe(false);
    expect(find(".text").textContent.trim()).toBe("Save");
    expect(find(".turning")).not.toBeNull();

    host.busy.set(false);
    TestBed.tick();
    for (const button of buttons) expect(button.hasAttribute("aria-busy")).toBe(false);
    expect(find(".turning")).toBeNull();
  });
});
