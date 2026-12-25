import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PanelHeader } from "./panel-header";

@Component({
  imports: [PanelHeader],
  template: `
    <app-panel-header [heading]="heading()" [withTabs]="withTabs()">
      <i class="content"></i>
      <button data-panel-action type="button">Close</button>
    </app-panel-header>
  `,
})
class Host {
  readonly heading = signal("Files");
  readonly withTabs = signal(false);
}

it("puts the title and the content before the actions", async () => {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const header = (fixture.nativeElement as HTMLElement).querySelector("app-panel-header")!;
  const title = header.querySelector(".title")!;
  expect(title.textContent).toBe("Files");
  expect(title.nextElementSibling!.className).toBe("content");
  expect(header.lastElementChild!.textContent).toBe("Close");
  fixture.componentInstance.heading.set("");
  fixture.componentInstance.withTabs.set(true);
  await fixture.whenStable();
  expect(header.querySelector(".title")).toBeNull();
  expect(header.classList.contains("with-tabs")).toBe(true);
});
