import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { CatalogChip, CatalogChips, CatalogSection } from "./catalog-discovery";
import { DocsLink, LearnMoreLink, RetryAction } from "./links";
import { SettingsSecretInput } from "./settings-secret-input";
import { SettingsEmpty, SettingsSkeleton, SettingsStatus, SettingsValue } from "./settings-status";

prepareJsdomForCarbon();

@Component({
  imports: [
    CatalogChip,
    CatalogChips,
    CatalogSection,
    DocsLink,
    LearnMoreLink,
    RetryAction,
    SettingsEmpty,
    SettingsSecretInput,
    SettingsSkeleton,
    SettingsStatus,
    SettingsValue,
  ],
  template: `
    <app-settings-status kind="ok" label="Connected" [dot]="dot()" />
    <app-settings-value mono [value]="0" />
    <app-settings-empty message="Nothing" [live]="true" />
    <app-settings-skeleton label="Loading devices" [rows]="2" />
    <app-settings-secret-input label="Token" [(value)]="secret" [(revealed)]="revealed" />
    <app-docs-link [url]="docs()">Docs</app-docs-link>
    <app-learn-more-link url="https://docs.example.com" />
    <app-retry-action [disabled]="disabled()" (retry)="events.push('retry')" />
    <app-catalog-chips label="Kinds">
      <button appCatalogChip [active]="true" (click)="events.push('all')">All</button>
      <button appCatalogChip [active]="false">Media</button>
    </app-catalog-chips>
    <app-catalog-section
      section="featured"
      heading="Featured"
      [viewAllLabel]="viewAll()"
      (viewAll)="events.push('featured')"
    >
      Cards
    </app-catalog-section>
  `,
})
class Host {
  readonly dot = signal(true);
  readonly docs = signal("https://docs.example.com");
  readonly secret = signal("hidden");
  readonly revealed = signal(false);
  readonly disabled = signal(false);
  readonly viewAll = signal<string | undefined>("View all");
  readonly events: string[] = [];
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

it("shows a status in words, with or without a dot", async () => {
  const { fixture, host, find } = await setup();
  const status = find(".settings-status");
  expect([status.dataset["kind"], status.textContent.trim()]).toEqual(["ok", "Connected"]);
  expect(status.querySelector(".settings-status__dot")).not.toBeNull();
  host.dot.set(false);
  await fixture.whenStable();
  expect(status.querySelector(".settings-status__dot")).toBeNull();
});

it("shows a value, an empty group and rows that load", async () => {
  const { find } = await setup();
  expect(find(".settings-row__value--mono").textContent).toBe("0");
  expect(find(".settings-empty [role=status]").textContent).toBe("Nothing");
  const skeleton = find("app-settings-skeleton");
  expect(skeleton.getAttribute("aria-busy")).toBe("true");
  expect(skeleton.querySelector(".sr-only")!.textContent).toBe("Loading devices");
  expect(skeleton.querySelectorAll(".row")).toHaveLength(2);
});

it("hides a secret until it is revealed", async () => {
  const { fixture, host, find } = await setup();
  const input = find<HTMLInputElement>("app-settings-secret-input input");
  expect(input.getAttribute("aria-label")).toBe("Token");
  find("app-settings-secret-input button").click();
  await fixture.whenStable();
  expect(host.revealed()).toBe(true);
  input.value = "new";
  input.dispatchEvent(new Event("input"));
  expect(host.secret()).toBe("new");
});

it("opens links in a new tab without a way back", async () => {
  const { find } = await setup();
  const link = find<HTMLElementTagNameMap["cds-link"]>("app-docs-link cds-link");
  expect(link).toMatchObject({ href: "https://docs.example.com", target: "_blank" });
  expect(link.rel).toContain("noopener");
  expect(find("app-learn-more-link").textContent).toBe("Learn more");
});

it("does not run a link that a plugin made up", async () => {
  const { fixture, host, find } = await setup();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  host.docs.set("javascript:alert(1)");
  await fixture.whenStable();
  const link = find<HTMLElementTagNameMap["cds-link"]>("app-docs-link cds-link");
  await link.updateComplete;
  expect(link.href).toBe("unsafe:javascript:alert(1)");
  expect(link.shadowRoot!.querySelector("a")!.protocol).toBe("unsafe:");
});

it("asks to try again, unless it is disabled", async () => {
  const { fixture, host, find } = await setup();
  find("app-retry-action cds-button").click();
  host.disabled.set(true);
  await fixture.whenStable();
  find("app-retry-action cds-button").click();
  expect(host.events).toEqual(["retry"]);
});

it("shows the parts of a catalog", async () => {
  const { fixture, host, find } = await setup();
  expect(find("app-catalog-chips [role=group]").getAttribute("aria-label")).toBe("Kinds");
  const chips = [...document.querySelectorAll("button[appCatalogChip]")];
  expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  expect(chips[0]!.getAttribute("type")).toBe("button");
  const section = find('[data-catalog-section="featured"]');
  expect(section.classList).toContain("deferred");
  section.querySelector("cds-button")!.click();
  expect(host.events).toEqual(["featured"]);
  host.viewAll.set(undefined);
  await fixture.whenStable();
  expect(section.querySelector("cds-button")).toBeNull();
  expect(section.classList).not.toContain("deferred");
});
