import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import add from "@carbon/icons/es/add/16.js";
import { iconData } from "@ui/components/icon-data.ts";
import type { IconData } from "@ui/components/icon-data-types.ts";
import { IconDirective, type CarbonIcon } from "./icon.directive";

const masked: IconData = {
  attributes: { viewBox: "0 0 8 8", class: "masked" },
  children: [
    ["mask", { id: "hole" }, [["circle", { r: "2" }]]],
    ["rect", { mask: "url(#hole)", width: "8" }],
  ],
};

@Component({
  imports: [IconDirective],
  template: `
    <svg class="mine" width="32" [appIcon]="icon()" [iconLabel]="label()"></svg>
    <svg [appIcon]="masked"></svg>
    <svg [appIcon]="masked"></svg>
    <svg slot="icon" [appIcon]="icon()"></svg>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly icon = signal<CarbonIcon | IconData>(add);
  readonly label = signal("");
  readonly masked = masked;
}

describe("IconDirective", () => {
  const render = async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const [first, second, third] = (fixture.nativeElement as HTMLElement).querySelectorAll("svg");
    if (!first || !second || !third) throw new Error("No icons");
    return { fixture, first, second, third };
  };

  it("draws a Carbon icon and leaves attributes of the template alone", async () => {
    const { first } = await render();
    expect(first.getAttribute("viewBox")).toBe("0 0 32 32");
    expect(first.getAttribute("width")).toBe("32");
    expect(first.getAttribute("height")).toBe("16");
    expect(first.getAttribute("class")).toBe("mine");
    expect(first.firstElementChild?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(first.querySelectorAll("path")).toHaveLength(1);
  });

  it("replaces shapes and attributes when the icon changes", async () => {
    const { fixture, first } = await render();
    fixture.componentInstance.icon.set(iconData.share);
    await fixture.whenStable();
    expect(first.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(first.getAttribute("stroke")).toBe("currentColor");
    expect(first.hasAttribute("height")).toBe(false);
    expect(first.querySelectorAll("circle")).toHaveLength(3);
    expect(first.querySelectorAll("path")).toHaveLength(0);
  });

  // Carbon fills what is in the icon slot of a button.
  it("keeps an outline an outline in a slot", async () => {
    const { fixture, first } = await render();
    const slotted = (fixture.nativeElement as HTMLElement).querySelector<SVGElement>("[slot]");
    expect(slotted?.style.getPropertyValue("fill")).toBe("");
    fixture.componentInstance.icon.set(iconData.archive);
    await fixture.whenStable();
    expect(slotted?.style.getPropertyValue("fill")).toBe("none");
    expect(first.style.getPropertyValue("fill")).toBe("");
  });

  it("is hidden from assistive technology until it has a label", async () => {
    const { fixture, first } = await render();
    expect(first.getAttribute("aria-hidden")).toBe("true");
    expect(first.hasAttribute("role")).toBe(false);
    fixture.componentInstance.label.set("Add");
    await fixture.whenStable();
    expect(first.hasAttribute("aria-hidden")).toBe(false);
    expect(first.getAttribute("role")).toBe("img");
    expect(first.getAttribute("aria-label")).toBe("Add");
  });

  it("gives every copy its own ids", async () => {
    const { second, third } = await render();
    const ids = [second, third].map((svg) => svg.querySelector("mask")?.id);
    expect(new Set(ids).size).toBe(2);
    expect(second.querySelector("rect")?.getAttribute("mask")).toBe(`url(#${ids[0]})`);
    expect(third.querySelector("rect")?.getAttribute("mask")).toBe(`url(#${ids[1]})`);
    expect(second.classList).toContain("masked");
  });
});
