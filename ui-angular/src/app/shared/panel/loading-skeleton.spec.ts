import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PanelLoadingSkeleton, type PanelSkeletonVariant } from "./loading-skeleton";

@Component({
  imports: [PanelLoadingSkeleton],
  template: `
    <app-panel-loading-skeleton
      [variant]="variant()"
      [label]="'Loading ' + variant()"
      [overlay]="overlay()"
      [compact]="compact()"
    />
    <app-panel-loading-skeleton class="plain" label="Loading" />
  `,
})
class Host {
  readonly variant = signal<PanelSkeletonVariant>("files");
  readonly overlay = signal(false);
  readonly compact = signal(false);
}

const SHAPES: Record<PanelSkeletonVariant, number> = {
  board: 2 + 4 * 2 + 10,
  browser: 4,
  "browser-viewport": 1,
  chat: 5,
  desktop: 0,
  discussion: 4,
  document: 6,
  "file-list": 15,
  files: 17,
  review: 8,
  terminal: 6,
};

async function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host: fixture.componentInstance,
    skeleton: root.querySelector<HTMLElement>("app-panel-loading-skeleton")!,
    plain: root.querySelector<HTMLElement>(".plain")!,
  };
}

it.each(Object.entries(SHAPES) as [PanelSkeletonVariant, number][])(
  "announces the outline of %s by its label",
  async (variant, count) => {
    const { fixture, host, skeleton } = await setup();
    host.variant.set(variant);
    await fixture.whenStable();
    expect(skeleton.getAttribute("role")).toBe("status");
    expect(skeleton.getAttribute("aria-busy")).toBe("true");
    expect(skeleton.getAttribute("aria-label")).toBe(`Loading ${variant}`);
    expect(skeleton.dataset["panelSkeleton"]).toBe(variant);
    expect(skeleton.querySelectorAll(".skeleton")).toHaveLength(count);
    expect(skeleton.textContent.trim()).toBe(variant === "desktop" ? "Loading desktop" : "");
  },
);

it("can be small, lie over other content, and is a list of files by default", async () => {
  const { fixture, host, skeleton, plain } = await setup();
  expect(plain.dataset["panelSkeleton"]).toBe("files");
  expect(plain.className).toBe("plain");
  host.overlay.set(true);
  host.compact.set(true);
  await fixture.whenStable();
  expect([...skeleton.classList].toSorted()).toEqual(["compact", "overlay"]);
});
