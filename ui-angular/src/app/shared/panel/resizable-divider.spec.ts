import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PanelDivider } from "./resizable-divider";

@Component({
  imports: [PanelDivider],
  template: `
    <app-resizable-divider
      label="Resize files"
      [orientation]="orientation()"
      [splitRatio]="ratio()"
      [minRatio]="0.2"
      [maxRatio]="0.5"
      [measureSize]="size"
      (resized)="ratio.set($event)"
      (resizeEnded)="ended.push($event)"
    />
  `,
})
class Host {
  readonly orientation = signal<"vertical" | "horizontal">("vertical");
  readonly ratio = signal(0.3);
  readonly ended: number[] = [];
  readonly size = () => 400;
}

// What the pointer and the keys do is in shell/frame/resizable-divider.spec.ts.
it("is a separator with the limits, the name and the outputs of the directive", async () => {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const divider = (fixture.nativeElement as HTMLElement).querySelector("app-resizable-divider")!;
  const read = (...names: string[]) => names.map((name) => divider.getAttribute(name));
  expect(read("role", "tabindex", "aria-label", "aria-orientation")).toEqual([
    "separator",
    "0",
    "Resize files",
    "vertical",
  ]);
  expect(read("aria-valuemin", "aria-valuenow", "aria-valuemax")).toEqual(["20", "30", "50"]);
  divider.dispatchEvent(new KeyboardEvent("keydown", { key: "End" }));
  await fixture.whenStable();
  expect(host.ratio()).toBe(0.5);
  expect(host.ended).toEqual([0.5]);
  expect(read("aria-valuenow")).toEqual(["50"]);
  host.orientation.set("horizontal");
  await fixture.whenStable();
  expect(read("aria-orientation")).toEqual(["horizontal"]);
});
