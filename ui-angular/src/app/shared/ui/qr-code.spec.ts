import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import qrcode from "qrcode";
import { expect, it } from "vitest";
import { QrCode } from "./qr-code";

const URL_VALUE = "https://example.test/approve?code=ABCD-1234";

@Component({
  imports: [QrCode],
  template: `<app-qr-code size="116px" label="Approval link" [value]="value()" />`,
})
class Host {
  readonly value = signal(URL_VALUE);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const host = fixture.nativeElement as HTMLElement;
  return {
    page: fixture.componentInstance,
    svg: host.querySelector<SVGSVGElement>("svg.qr-code")!,
  };
}

/** The dark cells that the path covers, and how many there are for each side. */
function drawn(svg: SVGSVGElement) {
  const extent = Number(svg.getAttribute("viewBox")?.split(" ")[2]);
  const cells = new Set<string>();
  const path = svg.querySelector("path")?.getAttribute("d") ?? "";
  const run = /M(\d+) (\d+)h(\d+)v1h-(\d+)z/gu;
  expect(path.replaceAll(run, "")).toBe("");
  for (const [, x, y, width, back] of path.matchAll(run)) {
    expect(back).toBe(width);
    for (let column = 0; column < Number(width); column += 1) {
      cells.add(`${Number(x) + column},${y}`);
    }
  }
  return { extent, cells };
}

function expected(value: string) {
  const { size, data } = qrcode.create(value, { errorCorrectionLevel: "M" }).modules;
  const cells = new Set<string>();
  data.forEach((dark, index) => {
    if (dark) {
      cells.add(`${(index % size) + 4},${Math.floor(index / size) + 4}`);
    }
  });
  return { extent: size + 8, cells };
}

it("draws every module of the code inside a border of four", () => {
  const { page, svg } = mount();
  expect(drawn(svg)).toEqual(expected(URL_VALUE));
  const longer = `${URL_VALUE}&${"path=".repeat(60)}`;
  page.value.set(longer);
  TestBed.tick();
  expect(drawn(svg)).toEqual(expected(longer));
  expect(drawn(svg).extent).toBeGreaterThan(expected(URL_VALUE).extent);
});

it("is a picture with a name, in black on white", () => {
  const { svg } = mount();
  expect(svg.getAttribute("role")).toBe("img");
  expect(svg.getAttribute("aria-label")).toBe("Approval link");
  expect(svg.style.width).toBe("116px");
  expect(svg.querySelector("path")?.getAttribute("fill")).toBe("#000");
  const { backgroundColor } = getComputedStyle(svg);
  expect(["#fff", "rgb(255, 255, 255)"]).toContain(backgroundColor);
});
