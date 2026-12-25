import {
  Component,
  inject,
  Injector,
  input,
  signal,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { type FloatingContent, FloatingContentOutlet } from "./floating-content";
import { MenuHost } from "./menu-types";
import { isOnTheWay, sideOf } from "./pointer-aim";
import { renderPage } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  selector: "app-part",
  template: `<b>{{ name() }}</b
    >{{ host.rowId("x") }}`,
})
class Part {
  readonly name = input("");
  protected readonly host = inject(MenuHost);
}

@Component({
  imports: [FloatingContentOutlet],
  template: `
    <p>
      <ng-container
        *appFloatingContent="content(); context: { $implicit: name() }; injector: injector"
        ><i>{{ content() }}</i></ng-container
      >
    </p>
    <ng-template #template let-name><input [attr.aria-label]="name" /></ng-template>
  `,
})
class Host {
  readonly template = viewChild.required<TemplateRef<unknown>>("template");
  readonly content = signal<FloatingContent>("Text");
  readonly name = signal("first");
  readonly injector = Injector.create({
    providers: [{ provide: MenuHost, useValue: { rowId: (id: string) => `row-${id}` } }],
    parent: inject(Injector),
  });
}

afterEach(() => TestBed.resetTestingModule());

describe("FloatingContentOutlet", () => {
  it("shows a text, a template with its context, and a component with its inputs", async () => {
    const page = await renderPage(Host);
    const { host } = page;
    expect(page.get("p").innerHTML).toContain("<i>Text</i>");

    host.content.set(host.template());
    await page.settle();
    const field = page.get("p input");
    expect(field.ariaLabel).toBe("first");
    host.name.set("second");
    await page.settle();
    expect(page.get("p input")).toBe(field);
    expect(field.ariaLabel).toBe("second");

    host.content.set({ component: Part, inputs: { name: "Part" } });
    await page.settle();
    const part = page.get("p app-part");
    expect(part.textContent).toBe("Partrow-x");
    host.content.set({ component: Part, inputs: { name: "Again" } });
    await page.settle();
    expect(page.get("p app-part")).toBe(part);
    expect(part.textContent).toBe("Againrow-x");
    expect(document.querySelector("p input")).toBeNull();
  });
});

describe("the way of the pointer to a surface", () => {
  const rect = (x: number, y: number, width: number, height: number) =>
    ({ left: x, top: y, right: x + width, bottom: y + height, x, y, width, height }) as DOMRect;
  const anchor = rect(100, 100, 100, 30);

  it.each([
    ["right", rect(204, 96, 80, 200), { x: 202, y: 180 }, { x: 150, y: 250 }],
    ["left", rect(10, 96, 86, 200), { x: 98, y: 180 }, { x: 150, y: 250 }],
    ["bottom", rect(100, 134, 200, 80), { x: 180, y: 132 }, { x: 300, y: 110 }],
    ["top", rect(100, 10, 200, 86), { x: 180, y: 98 }, { x: 300, y: 120 }],
  ] as const)("on its %s side", (side, surface, towards, away) => {
    expect(sideOf(anchor, surface)).toBe(side);
    const apex = { x: 150, y: 115 };
    expect(isOnTheWay(apex, surface, side, towards)).toBe(true);
    expect(isOnTheWay(apex, surface, side, away)).toBe(false);
  });
});
