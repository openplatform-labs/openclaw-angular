import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { CdsButton } from "./elements/button";
import { CdsCheckbox } from "./elements/checkbox";
import { CdsLink } from "./elements/link";
import { CdsModal, CdsModalCloseButton, CdsModalHeader } from "./elements/modal";
import { CdsSearch } from "./elements/search";
import { CdsTextInput } from "./elements/text-input";
import { prepareJsdomForCarbon } from "./testing/jsdom";

prepareJsdomForCarbon();

@Component({
  imports: [
    CdsButton,
    CdsCheckbox,
    CdsModal,
    CdsModalCloseButton,
    CdsModalHeader,
    CdsSearch,
    CdsTextInput,
  ],
  template: `
    <cds-button kind="ghost" tooltipText="Add" [disabled]="busy()" (click)="clicks = clicks + 1">
      <svg slot="icon"></svg>
    </cds-button>
    <cds-button type="submit" disabled>Save</cds-button>
    <cds-text-input label="Name" [maxCount]="20" [(value)]="name" [invalid]="busy()" />
    <cds-checkbox labelText="Accept" [(checked)]="accepted" />
    <cds-search labelText="Search" [(value)]="term" />
    <cds-modal
      [(open)]="open"
      (cds-modal-beingclosed)="busy() ? $event.preventDefault() : null"
      (cds-modal-closed)="closedBy = $event.detail.triggeredBy"
    >
      <cds-modal-header><cds-modal-close-button /></cds-modal-header>
    </cds-modal>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly busy = signal(false);
  readonly name = signal("claw");
  readonly accepted = signal(false);
  readonly term = signal("");
  readonly open = signal(false);
  clicks = 0;
  closedBy: EventTarget | null = null;
}

describe("Carbon elements", () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const element = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag, index = 0) => {
    const found = (fixture.nativeElement as HTMLElement).querySelectorAll(tag)[index];
    if (!found) throw new Error(`No ${tag}`);
    return found;
  };
  const settle = async () => {
    await fixture.whenStable();
    for (const child of (fixture.nativeElement as HTMLElement).querySelectorAll("*")) {
      await (child as { updateComplete?: Promise<boolean> }).updateComplete;
    }
  };
  const inside = <T extends HTMLElement>(owner: HTMLElement, selector: string): T => {
    const found = owner.shadowRoot?.querySelector<T>(selector);
    if (!found) throw new Error(`No ${selector}`);
    return found;
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement);
    await settle();
  });

  it("sets properties, with and without a value", async () => {
    const [icon, save] = [element("cds-button"), element("cds-button", 1)];
    expect(icon.kind).toBe("ghost");
    expect(icon.disabled).toBe(false);
    expect(save.disabled).toBe(true);
    expect(save.type).toBe("submit");
    expect(element("cds-text-input").maxCount).toBe(20);

    host.busy.set(true);
    await settle();
    expect(icon.disabled).toBe(true);
    host.busy.set(false);
    await settle();
    expect(icon.disabled).toBe(false);
    expect(icon.hasAttribute("disabled")).toBe(false);
  });

  it("names an icon button and lets its click through", () => {
    const button = inside<HTMLButtonElement>(element("cds-button"), "button");
    expect(button.getAttribute("aria-label")).toBe("Add");
    button.click();
    expect(host.clicks).toBe(1);
  });

  it("keeps a text field and its signal the same", async () => {
    const field = element("cds-text-input");
    const input = inside<HTMLInputElement>(field, "input");
    expect(input.value).toBe("claw");

    input.value = "lobster";
    input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    expect(host.name()).toBe("lobster");

    host.name.set("crab");
    await settle();
    expect(input.value).toBe("crab");
  });

  it("keeps a checkbox and its signal the same", async () => {
    const input = inside<HTMLInputElement>(element("cds-checkbox"), "input");
    input.click();
    expect(host.accepted()).toBe(true);
    await settle();
    host.accepted.set(false);
    await settle();
    expect(input.checked).toBe(false);
  });

  it("reads the new value of a search field, which Carbon announces before it is set", async () => {
    const input = inside<HTMLInputElement>(element("cds-search"), "input");
    input.value = "tide";
    input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    await settle();
    expect(host.term()).toBe("tide");
    expect(element("cds-search").value).toBe("tide");
  });

  it("closes a modal into its signal, unless the closing is refused", async () => {
    host.open.set(true);
    await settle();
    const modal = element("cds-modal");
    const close = element("cds-modal-close-button");
    expect(modal.open).toBe(true);

    host.busy.set(true);
    await settle();
    close.click();
    expect(modal.open).toBe(true);
    expect(host.open()).toBe(true);

    host.busy.set(false);
    await settle();
    close.click();
    expect(modal.open).toBe(false);
    expect(host.open()).toBe(false);
    expect(host.closedBy).not.toBeNull();
  });
});

@Component({
  imports: [CdsButton, CdsLink],
  template: `
    <cds-link [href]="address()">Page</cds-link>
    <cds-button [href]="address()">Page</cds-button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Links {
  readonly address = signal("/settings?tab=a#b");
}

it("does not run a script from an address, like an <a> of Angular", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const fixture = TestBed.createComponent(Links);
  const root: HTMLElement = fixture.nativeElement;
  const addresses = () =>
    [...root.querySelectorAll<HTMLElement & { href: string }>("cds-link, cds-button")].map(
      (element) => element.href,
    );
  await fixture.whenStable();
  expect(addresses()).toEqual(["/settings?tab=a#b", "/settings?tab=a#b"]);

  fixture.componentInstance.address.set("javascript:alert(1)");
  await fixture.whenStable();
  expect(addresses()).toEqual(["unsafe:javascript:alert(1)", "unsafe:javascript:alert(1)"]);
});
