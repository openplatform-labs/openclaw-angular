import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createPendingSettingsTarget } from "@ui/lib/settings-target-arrival.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { SettingsDetailsRow, SettingsDisclosure } from "./settings-disclosure";
import { SettingsRow } from "./settings-row";

prepareJsdomForCarbon();

@Component({
  imports: [SettingsDetailsRow, SettingsDisclosure, SettingsRow],
  template: `
    <app-settings-disclosure
      setting="local.sidebarLiveActivity"
      detailsId="advanced"
      label="Advanced"
      [(open)]="open"
    >
      <app-settings-row class="inside" setting="local.lobsterPetSounds" label="Inside" />
    </app-settings-disclosure>
    <app-settings-details-row
      setting="local.sessionDeleteConfirm"
      label="Memory"
      detailsLabel="Show the parts"
      [hasDetails]="details()"
    >
      <span data-row-control class="control">On</span>
      <app-settings-row class="part" label="Part" />
    </app-settings-details-row>
  `,
})
class Host {
  readonly open = signal(false);
  readonly details = signal(true);
}

async function setup() {
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => fixture.destroy());
  await fixture.whenStable();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;
  return { fixture, host: fixture.componentInstance, find };
}

describe("a disclosure", () => {
  it("is a native one, which links to a row inside can open", async () => {
    const { fixture, host, find } = await setup();
    const details = find<HTMLDetailsElement>("details");
    expect([details.id, details.open]).toEqual(["advanced", false]);
    expect(find("summary").matches(".settings-row#local\\.sidebarLiveActivity")).toBe(true);
    expect(find(".inside").closest("details")).toBe(details);
    host.open.set(true);
    await fixture.whenStable();
    expect(details.open).toBe(true);
    details.open = false;
    details.dispatchEvent(new Event("toggle"));
    expect(host.open()).toBe(false);
  });
});

it("opens for a link to a row inside, which takes the focus and a name", async () => {
  const { fixture, host, find } = await setup();
  const target = createPendingSettingsTarget(() => fixture.nativeElement);
  onTestFinished(() => target.dispose());
  target.request("local.lobsterPetSounds");
  target.commit();
  const row = find(".inside");
  await vi.waitFor(() => expect(document.activeElement).toBe(row));
  expect(find<HTMLDetailsElement>("details").open).toBe(true);
  expect(document.getElementById(row.getAttribute("aria-labelledby")!)!.textContent.trim()).toBe(
    "Inside",
  );
  await vi.waitFor(() => expect(host.open()).toBe(true));
});

describe("a row with more rows behind it", () => {
  it("shows them below the row, and keeps its own control", async () => {
    const { fixture, host, find } = await setup();
    const row = find("#local\\.sessionDeleteConfirm");
    const button = row.querySelector("button")!;
    expect(row.querySelector(".control")).not.toBeNull();
    expect([button.getAttribute("aria-label"), button.getAttribute("aria-expanded")]).toEqual([
      "Show the parts",
      "false",
    ]);
    expect(find(".part")).toBeNull();
    button.click();
    await fixture.whenStable();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(find(".settings-subrows .part")).not.toBeNull();
    host.details.set(false);
    await fixture.whenStable();
    expect([find(".part"), row.querySelector("button")]).toEqual([null, null]);
  });
});
