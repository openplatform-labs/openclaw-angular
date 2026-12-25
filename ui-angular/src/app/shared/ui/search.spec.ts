import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { registryFor } from "@ui/components/overlay-registry.ts";
import type { Overlay } from "@ui/components/overlay-types.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { HeaderSearch, HeaderSearchField, HeaderSearchToggle } from "./header-search";
import { KeyboardHintsService } from "./kbd";
import { SearchField } from "./search-field";

prepareJsdomForCarbon();

@Component({
  imports: [HeaderSearch, HeaderSearchField, HeaderSearchToggle, SearchField],
  template: `
    <div class="page" (keydown)="keys.push($event.key)">
      <app-search-field label="Filter" [(query)]="filter" />
    </div>
    <div class="surface" (keydown)="keys.push($event.key)">
      <app-header-search
        label="Search models"
        [(query)]="query"
        [disabled]="disabled()"
        [initialFocus]="initialFocus"
      />
      <button class="other" type="button">Other</button>
    </div>
    @if (own()) {
      <app-header-search label="Own" [(query)]="query">
        <input appHeaderSearchField role="combobox" aria-expanded="false" />
      </app-header-search>
    }
    <div class="heading">
      @if (open()) {
        <input
          appHeaderSearchField
          label="In the heading"
          autoFocus
          [(query)]="query"
          [ownsEscape]="ownsEscape()"
          (closed)="open.set(false)"
        />
      }
      <app-header-search-toggle label="Search" [open]="open()" (toggled)="open.set(!open())" />
    </div>
  `,
})
class Host {
  static focus: "popover" | "menu" | undefined;
  readonly filter = signal("");
  readonly query = signal("");
  readonly disabled = signal(false);
  readonly own = signal(false);
  readonly open = signal(false);
  readonly ownsEscape = signal(true);
  readonly initialFocus = Host.focus;
  readonly keys: string[] = [];
}

let fixture: ComponentFixture<Host>;
let host: Host;
const element = () => fixture.nativeElement as HTMLElement;
const find = <T extends HTMLElement>(selector: string) => element().querySelector<T>(selector)!;
const field = () => find<HTMLInputElement>(".surface input");

function key(target: EventTarget, name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    composed: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
}

async function mount(focus?: "popover" | "menu", asOverlay = false): Promise<void> {
  Host.focus = focus;
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(element());
  if (asOverlay) {
    fixture.changeDetectorRef.detectChanges();
    const { stack } = registryFor(document);
    stack.push({ open: true, surface: find(".surface") } as unknown as Overlay);
    onTestFinished(() => void stack.pop());
  }
  await fixture.whenStable();
}

beforeEach(() => {
  HTMLElement.prototype.checkVisibility ??= () => true;
});

afterEach(() => fixture.destroy());

describe("search field", () => {
  const search = () => find("cds-search") as HTMLElementTagNameMap["cds-search"];
  const input = () => search().shadowRoot!.querySelector("input")!;

  it("filters while typing and clears with Escape first", async () => {
    await mount();
    await search().updateComplete;
    input().focus();
    type(input(), "abc");
    await fixture.whenStable();
    expect(host.filter()).toBe("abc");
    key(input(), "Escape");
    await fixture.whenStable();
    expect(host.filter()).toBe("");
    expect(host.keys).toEqual([]);
    key(input(), "Escape");
    expect(host.keys).toEqual(["Escape"]);
  });

  it("is a search field to screen readers and phone keyboards", async () => {
    await mount();
    await search().updateComplete;
    expect(input().type).toBe("search");
  });

  it("takes the focus when it was just created", async () => {
    const created = TestBed.createComponent(SearchField);
    created.componentRef.setInput("label", "Later");
    document.body.append(created.nativeElement);
    created.detectChanges();
    created.componentInstance.focus();
    await created.whenStable();
    const later = created.nativeElement.querySelector("cds-search")!;
    await later.updateComplete;
    await Promise.resolve();
    expect(document.activeElement).toBe(later);
    created.destroy();
  });

  it("is marked with the reason why its text cannot be used", async () => {
    const created = TestBed.createComponent(SearchField);
    onTestFinished(() => created.destroy());
    created.componentRef.setInput("label", "Search");
    document.body.append(created.nativeElement as HTMLElement);
    const element = (created.nativeElement as HTMLElement).querySelector("cds-search")!;
    const attributes = async () => {
      created.detectChanges();
      await element.updateComplete;
      await Promise.resolve();
      const field = element.shadowRoot!.querySelector("input")!;
      return [field.getAttribute("aria-invalid"), field.getAttribute("aria-description")];
    };
    expect(await attributes()).toEqual([null, null]);
    created.componentRef.setInput("invalid", "Too long");
    expect(await attributes()).toEqual(["true", "Too long"]);
    created.componentRef.setInput("invalid", "");
    expect(await attributes()).toEqual([null, null]);
  });

  it("does not clear the text when Escape ends a composition", async () => {
    await mount();
    host.filter.set("가나");
    await fixture.whenStable();
    await search().updateComplete;
    input().focus();
    key(input(), "Escape", { isComposing: true });
    await fixture.whenStable();
    expect(host.filter()).toBe("가나");
    expect(host.keys).toEqual([]);
  });
});

describe("header search", () => {
  it("clears with the button or Escape and gives the empty Escape to the surface", async () => {
    await mount();
    expect(field().getAttribute("aria-label")).toBe("Search models");
    expect(field().placeholder).toBe("Search models");
    type(field(), "gpt");
    await fixture.whenStable();
    expect(host.query()).toBe("gpt");
    find(".surface app-header-search button").click();
    await fixture.whenStable();
    expect(field().value).toBe("");
    expect(document.activeElement).toBe(field());
    expect(element().querySelector(".surface app-header-search button")).toBeNull();

    type(field(), "gpt");
    await fixture.whenStable();
    expect(key(field(), "Escape", { isComposing: true }).defaultPrevented).toBe(false);
    expect(key(field(), "Escape", { shiftKey: true }).defaultPrevented).toBe(false);
    expect(host.query()).toBe("gpt");
    host.keys.length = 0;
    expect(key(field(), "Escape").defaultPrevented).toBe(true);
    await fixture.whenStable();
    expect(host.query()).toBe("");
    expect(host.keys).toEqual([]);
    expect(key(field(), "Escape").defaultPrevented).toBe(false);
    expect(host.keys).toEqual(["Escape"]);
  });

  it("gives a passed input its name, text and state", async () => {
    await mount();
    host.own.set(true);
    host.query.set("abc");
    await fixture.whenStable();
    const input = find<HTMLInputElement>('input[role="combobox"]');
    expect(input.getAttribute("aria-label")).toBe("Own");
    expect(input.value).toBe("abc");
    type(input, "abcd");
    await fixture.whenStable();
    expect(host.query()).toBe("abcd");
    expect(field().value).toBe("abcd");
  });

  it("takes keys from anywhere in the top surface, and only there", async () => {
    await mount(undefined, true);
    const other = find(".other");
    other.focus();
    key(other, "ArrowDown");
    key(other, " ");
    key(other, "a", { ctrlKey: true });
    expect(document.activeElement).toBe(other);
    key(other, "a");
    expect(document.activeElement).toBe(field());

    other.focus();
    registryFor(document).stack.push({
      open: true,
      surface: document.createElement("div"),
    } as unknown as Overlay);
    key(other, "a");
    registryFor(document).stack.pop();
    expect(document.activeElement).toBe(other);

    host.disabled.set(true);
    await fixture.whenStable();
    key(other, "a");
    expect(document.activeElement).toBe(other);
  });

  it("asks for the first focus of its surface, but not on a touch device", async () => {
    await mount("popover", true);
    expect(field().hasAttribute("autofocus")).toBe(true);
    expect(document.activeElement).toBe(field());
    fixture.destroy();

    await mount("menu");
    expect(field().hasAttribute("data-initial-focus")).toBe(true);
    fixture.destroy();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: KeyboardHintsService, useValue: { visible: signal(false) } }],
    });
    await mount("popover", true);
    expect(field().hasAttribute("autofocus")).toBe(false);
    expect(document.activeElement).not.toBe(field());
  });

  it("opens a field in a heading, closes it with Escape and returns the focus", async () => {
    await mount();
    const toggle = find<HTMLButtonElement>("app-header-search-toggle button");
    expect(toggle.getAttribute("aria-label")).toBe("Search");
    toggle.click();
    await fixture.whenStable();
    const input = find<HTMLInputElement>(".heading input");
    expect(document.activeElement).toBe(input);
    expect(toggle.getAttribute("aria-label")).toBe("Close");
    host.ownsEscape.set(false);
    await fixture.whenStable();
    expect(key(input, "Escape").defaultPrevented).toBe(false);
    expect(host.open()).toBe(true);
    host.ownsEscape.set(true);
    await fixture.whenStable();
    key(input, "Escape");
    await fixture.whenStable();
    expect(element().querySelector(".heading input")).toBeNull();
    expect(document.activeElement).toBe(toggle);
  });
});
