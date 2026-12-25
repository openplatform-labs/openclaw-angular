import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { IconDirective } from "../carbon/icon.directive";
import { brandIcon, iconFor, iconMask, type IconName, keyboardIcon, MaskIcon } from "./icons";

@Component({
  imports: [IconDirective, MaskIcon],
  template: `
    <svg [appIcon]="iconFor(name())"></svg>
    <i [appMaskIcon]="name()" [size]="14"></i>
  `,
})
class Host {
  readonly name = signal<IconName>("copy");
  readonly iconFor = iconFor;
}

function decode(mask: string): Element {
  const source = decodeURIComponent(mask.slice('url("data:image/svg+xml,'.length, -2));
  return new DOMParser().parseFromString(source, "image/svg+xml").documentElement;
}

describe("icons", () => {
  it("finds icons by name, filled where a filled shape exists", () => {
    expect(iconFor("folder")).toBe(iconFor("folder"));
    expect(iconFor("copy", { filled: true })).toBe(iconFor("copy"));
    expect(brandIcon("github").attributes.viewBox).toBeTruthy();
    expect(keyboardIcon("⌘")).toBe(keyboardIcon("⌘"));
  });

  it("writes an icon as a mask that is a valid picture", () => {
    const svg = decode(iconMask("copy", 1.5));
    expect(svg.tagName).toBe("svg");
    expect(svg.getAttribute("stroke")).toBe("black");
    expect(svg.getAttribute("stroke-width")).toBe("1.5");
    expect(svg.querySelector("rect")?.getAttribute("width")).toBe("14");
  });

  it("follows another name in both forms", () => {
    const fixture = TestBed.createComponent(Host);
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    const svg = host.querySelector("svg");
    const mask = host.querySelector("i");
    const before = svg?.innerHTML;
    expect(mask?.getAttribute("aria-hidden")).toBe("true");
    expect(mask?.style.width).toBe("14px");
    fixture.componentInstance.name.set("lightbulb");
    TestBed.tick();
    expect(host.querySelector("svg")).toBe(svg);
    expect(svg?.innerHTML).not.toBe(before);
    expect(svg?.querySelectorAll("path")).toHaveLength(3);
  });
});
