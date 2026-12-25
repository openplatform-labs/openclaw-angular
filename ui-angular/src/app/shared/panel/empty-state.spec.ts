import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { iconFor } from "../ui/icons";
import { PanelEmptyState } from "./empty-state";

@Component({
  imports: [PanelEmptyState],
  template: `
    <app-panel-empty-state
      [heading]="heading()"
      [description]="description()"
      [icon]="icon()"
      [presentation]="presentation()"
      [headingLevel]="level()"
    >
      <img data-panel-icon alt="" />
      <code>Details</code>
      <button data-panel-action type="button">Start</button>
    </app-panel-empty-state>
    <app-panel-empty-state class="bare" />
    <app-panel-empty-state class="quiet" description="Loading." [announced]="false" />
  `,
})
class Host {
  readonly heading = signal("Browser");
  readonly description = signal("Nothing is open.");
  readonly icon = signal<ReturnType<typeof iconFor> | undefined>(iconFor("globe"));
  readonly presentation = signal<"desktop" | "mobile" | undefined>(undefined);
  readonly level = signal<number | undefined>(undefined);
}

it("announces the text and leaves the picture and the action out of it", async () => {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  const state = root.querySelector<HTMLElement>("app-panel-empty-state")!;
  const status = state.querySelector("[role=status]")!;
  const text = () => status.textContent.replace(/\s+/gu, " ").trim();
  expect([...status.children].map(({ localName }) => localName)).toEqual(["strong", "p", "code"]);
  expect(text()).toContain("Browser");
  expect(text()).toContain("Nothing is open.");
  const picture = state.querySelector("[aria-hidden=true]")!;
  expect(picture.querySelector("svg")).not.toBeNull();
  expect(picture.querySelector("img")).not.toBeNull();
  const action = state.querySelector("button")!;
  expect(status.contains(action)).toBe(false);
  expect(status.compareDocumentPosition(action)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

  action.focus();
  host.heading.set("Not running");
  host.description.set("");
  host.icon.set(undefined);
  host.presentation.set("mobile");
  await fixture.whenStable();
  expect(text()).toContain("Not running");
  expect(status.querySelector("p")).toBeNull();
  expect(picture.querySelector("svg")).toBeNull();
  expect(state.dataset["presentation"]).toBe("mobile");
  expect(state.querySelector("button")).toBe(action);

  const bare = root.querySelector(".bare")!;
  expect([...bare.children].every((part) => part.matches(":empty"))).toBe(true);
});

it("makes the title a heading of the page only where it is asked for", async () => {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector("[role=heading], [aria-level]")).toBeNull();
  fixture.componentInstance.level.set(2);
  await fixture.whenStable();
  expect(root.querySelector("[role=heading][aria-level='2']")?.textContent).toBe("Browser");
});

it("leaves the announcement to the element around it where that is asked for", async () => {
  const fixture = TestBed.createComponent(Host);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const quiet = (fixture.nativeElement as HTMLElement).querySelector(".quiet")!;
  expect(quiet.textContent).toContain("Loading.");
  expect(quiet.querySelector("[role=status]")).toBeNull();
});
