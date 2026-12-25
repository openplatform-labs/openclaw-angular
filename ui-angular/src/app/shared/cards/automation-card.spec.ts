import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { AutomationCard, AutomationCardClock, AutomationCardCopy } from "./automation-card";

prepareJsdomForCarbon();

@Component({
  imports: [AutomationCard, AutomationCardClock, AutomationCardCopy],
  template: `
    <app-automation-card [label]="label()">
      <app-automation-card-clock tile />
      <a appAutomationCardCopy href="/cron?job=a" heading="Digest" [detail]="detail()"></a>
    </app-automation-card>
  `,
})
class Host {
  readonly label = signal<string | undefined>("Automations");
  readonly detail = signal<string>("Every day");
}

it("holds the rows in one Carbon tile, as a group when it has a name", async () => {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const card = root.querySelector("app-automation-card")!;
  expect(card.getAttribute("role")).toBe("group");
  expect(card.getAttribute("aria-label")).toBe("Automations");
  const tile = card.querySelector("cds-tile")!;
  expect(tile.querySelector("svg")?.closest("[aria-hidden='true']")).not.toBeNull();
  const link = tile.querySelector("a")!;
  expect(link.getAttribute("href")).toBe("/cron?job=a");
  expect(link.querySelector("strong")?.textContent).toBe("Digest");
  expect(link.querySelector("small")?.textContent).toBe("Every day");
  fixture.componentInstance.label.set(undefined);
  fixture.componentInstance.detail.set("Paused");
  await fixture.whenStable();
  expect(card.hasAttribute("role")).toBe(false);
  expect(card.hasAttribute("aria-label")).toBe(false);
  expect(link.querySelector("small")?.textContent).toBe("Paused");
});
