import { Component, computed, inject, input, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { AppearancePicker } from "../../brand/appearance-picker";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import type { ComponentContent } from "../../floating/floating-content";
import { Menu } from "../../floating/menu";
import { focused, press, renderPage, type Page } from "../../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { createMenuFixture, menuProps, ownerProfiles } from "../testing/menu-harness";
import type { CustomSnooze } from "./custom-snooze";
import { drawSessionMenu, type SessionMenuViews } from "./draw-session-menu";
import { createSessionMenu } from "./session-menu";
import type { SessionAppearance } from "./session-appearance";
import type {
  CommunicationControls,
  SessionMenuAction,
  SessionMenuProps,
  SessionMenuSearch,
} from "./session-menu.types";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({ template: `<p [attr.role]="role()">{{ label() }}</p>` })
class Message {
  readonly role = input.required<string>();
  readonly label = input.required<string>();
}

@Component({
  template: `<input
    type="search"
    #field
    [attr.aria-label]="search().label"
    [value]="search().query()"
    (input)="search().setQuery(field.value)"
  />`,
})
class Search {
  readonly search = input.required<SessionMenuSearch>();
}

@Component({
  template: `
    @for (row of controls().rows; track row.direction) {
      @for (choice of row.choices; track choice.mode) {
        <button
          type="button"
          [attr.data-choice]="row.direction + ':' + choice.mode"
          [disabled]="choice.disabled"
          (click)="choice.select()"
        >
          {{ choice.label }}
        </button>
      }
    }
  `,
})
class Communication {
  readonly controls = input.required<CommunicationControls>();
}

@Component({
  imports: [AppearancePicker],
  template: `
    @for (generation of [picker().generation()]; track generation) {
      <openclaw-appearance-picker
        [icon]="picker().icon()"
        [color]="picker().color()"
        [iconDisabled]="picker().iconDisabled()"
        [colorDisabled]="picker().colorDisabled()"
        (appearanceChange)="picker().change($event)"
      />
    }
  `,
})
class Appearance {
  readonly picker = input.required<SessionAppearance>();
}

@Component({
  template: `
    @if (picker().open()) {
      <input type="datetime-local" #field [value]="picker().value()" />
      <button type="button" id="set" (click)="picker().setValue(field.value); picker().submit()">
        Set
      </button>
    }
  `,
})
class Snooze {
  readonly picker = input.required<CustomSnooze>();
}

const view = (component: ComponentContent["component"], inputs = {}) => ({ component, inputs });
const VIEWS: SessionMenuViews = {
  message: ({ label, role }) => view(Message, { label, role }),
  search: ({ search }) => view(Search, { search }),
  communication: ({ controls }) => view(Communication, { controls }),
  appearance: ({ picker }) => view(Appearance, { picker }),
  "custom-snooze": ({ picker }) => view(Snooze, { picker }),
  owner: ({ label }) => `Avatar of ${label}`,
  page: "more",
};

const PROPS = signal<SessionMenuProps>(menuProps());

@Component({
  imports: [Menu],
  template: `
    <button id="trigger" (click)="view.openAt({ x: 1, y: 2 })">Open</button>
    <app-menu
      #view
      transient
      [label]="menu.label()"
      [items]="entries"
      [escape]="menu.escape"
      (beforeShow)="menu.opened(view)"
      (itemSelect)="menu.itemSelect($event)"
      (afterHide)="menu.closed()"
    />
  `,
})
class Host {
  readonly context = inject(APPLICATION_CONTEXT);
  readonly shown = viewChild.required(Menu);
  readonly menu = createSessionMenu(PROPS);
  readonly entries = computed(() => drawSessionMenu(this.menu.entries(), VIEWS));
}

afterEach(() => TestBed.resetTestingModule());

async function open(overrides: Partial<SessionMenuProps> = {}) {
  const fixture = createMenuFixture({ "users.list": () => ownerProfiles("Ada", "Bob") });
  const calls: string[] = [];
  const onAction = vi.fn((action: SessionMenuAction) => void calls.push(action.kind));
  const onClose = vi.fn(() => void calls.push("close"));
  PROPS.set(menuProps({ onAction, onClose, snoozeAllowed: true, ...overrides }));
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: fixture.context }],
  });
  const page: Page<Host> = await renderPage(Host);
  const show = async () => {
    PROPS.update((props) => ({ ...props, anchor: { ...props.anchor } }));
    page.get("#trigger").click();
    await page.settle();
  };
  await show();
  const item = (id: string) => page.get(`[data-value="${id}"]`);
  return {
    calls,
    item,
    onAction,
    onClose,
    page,
    show,
    async click(id: string) {
      item(id).click();
      await page.settle();
    },
    isOpen: () => page.host.shown().open(),
  };
}

describe("a session menu in app-menu", () => {
  it("runs a row after it has closed, and opens again", async () => {
    const menu = await open();
    expect(menu.page.openNames("menu")).toEqual([menu.page.host.menu.label()]);
    await menu.click("rename");
    expect(menu.calls).toEqual(["close", "rename"]);
    expect(menu.isOpen()).toBe(false);
    await menu.show();
    expect(menu.isOpen()).toBe(true);
    await menu.click("toggle-archived");
    expect(menu.calls).toEqual(["close", "rename", "close", "toggle-archived"]);
  });

  it("uses the keys of its rows and those of Advanced", async () => {
    const menu = await open();
    press("p");
    await menu.page.settle();
    expect(menu.onAction).toHaveBeenLastCalledWith({ kind: "toggle-pin" });
    await menu.show();
    press("d");
    await menu.page.settle();
    expect(menu.onAction).toHaveBeenLastCalledWith({ kind: "delete" });
    expect(menu.onClose).toHaveBeenCalledTimes(2);
  });

  it("closes on Escape, tells its owner once and shows disabled rows with a reason", async () => {
    const menu = await open({ actionDisabledReasons: { rename: "No access" } });
    expect(menu.item("rename").getAttribute("aria-disabled")).toBe("true");
    menu.item("rename").click();
    expect(menu.onAction).not.toHaveBeenCalled();
    menu.item("toggle-pin").focus();
    press("Escape");
    await menu.page.settle();
    expect(menu.isOpen()).toBe(false);
    expect(menu.calls).toEqual(["close"]);
  });

  it("draws people with an avatar and filters them", async () => {
    const menu = await open();
    await vi.waitFor(() => menu.item("submenu:assign-owner"));
    await menu.click("submenu:assign-owner");
    await vi.waitFor(() => menu.item("assign-owner:human:profile-bob"));
    expect(menu.item("assign-owner:human:profile-bob").textContent).toContain("Avatar of Bob");
    const search = menu.page.get('input[type="search"]') as HTMLInputElement;
    search.value = "nobody";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await menu.page.settle();
    expect(document.querySelector('[data-value^="assign-owner:"]')).toBeNull();
    expect(menu.page.get('p[role="status"]').textContent).toContain("No people");
    search.value = "bob";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await menu.page.settle();
    await menu.click("assign-owner:human:profile-bob");
    expect(menu.onAction).toHaveBeenCalledWith({
      kind: "assign-owner",
      owner: { type: "human", id: "profile-bob" },
    });
  });

  it("walks the pages of the compact menu in place", async () => {
    const menu = await open({
      compact: true,
      session: {
        ...menuProps().session,
        effectiveCommunication: { send: "never", receive: "ask" },
      },
    });
    expect(menu.item("compact:open-advanced").textContent).toContain("more");
    await menu.click("compact:open-advanced");
    expect(menu.isOpen()).toBe(true);
    expect(menu.page.openNames("menu")).toHaveLength(1);
    expect(focused()?.dataset["value"]).toBe("compact:back");
    await menu.click("compact:open-icon");
    const choice = menu.page.get('openclaw-appearance-picker button:not([disabled])');
    choice.click();
    await menu.page.settle();
    expect(menu.isOpen()).toBe(true);
    await menu.click("compact:back-advanced");
    menu.page.get('[data-choice="send:always"]').click();
    await menu.page.settle();
    expect(menu.onAction).toHaveBeenLastCalledWith({
      kind: "set-communication",
      communication: { send: "always" },
    });
    expect(menu.isOpen()).toBe(false);
  });

  it("closes the form for a snooze time before the menu", async () => {
    const menu = await open();
    await menu.click("submenu:snooze");
    await menu.click("snooze-custom");
    const field = menu.page.get('input[type="datetime-local"]') as HTMLInputElement;
    field.focus();
    press("Escape");
    await menu.page.settle();
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
    expect(menu.isOpen()).toBe(true);
    await menu.click("snooze-custom");
    (menu.page.get('input[type="datetime-local"]') as HTMLInputElement).value =
      "2099-01-01T09:00";
    menu.page.get("#set").click();
    await menu.page.settle();
    expect(menu.calls).toEqual(["close", "snooze"]);
  });
});
