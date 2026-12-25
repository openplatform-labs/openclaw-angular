import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import type { SettingsRowStatus } from "./row-inputs";
import { SettingsNavRow } from "./settings-nav-row";
import { SettingsRow } from "./settings-row";
import { SettingsSecretInput } from "./settings-secret-input";
import { SettingsSelect } from "./settings-select";
import { SettingsPickerRow, SettingsSelectRow } from "./settings-select-row";
import { SettingsToggleRow } from "./settings-toggle-row";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

@Component({
  imports: [
    SettingsNavRow,
    SettingsPickerRow,
    SettingsRow,
    SettingsSecretInput,
    SettingsSelect,
    SettingsSelectRow,
    SettingsToggleRow,
  ],
  template: `
    <app-settings-row
      class="plain"
      setting="local.sidebarLiveActivity"
      info
      stacked="narrow"
      nested
      label="Plain"
      [description]="description()"
      [status]="status()"
      [error]="error()"
      [readOnly]="readOnly()"
      [modified]="modified()"
      [usingDefault]="usingDefault()"
      [pending]="pending()"
    >
      <app-settings-select [options]="efforts" [(value)]="effort" [accept]="accept" />
      <app-settings-secret-input [(value)]="secret" />
    </app-settings-row>
    <app-settings-row class="markup" stacked>
      <span data-row-label>Rich <b>label</b></span>
      <span data-row-description>Rich description</span>
    </app-settings-row>
    <app-settings-toggle-row
      class="toggle"
      setting="local.sessionDeleteConfirm"
      label="Toggle"
      [status]="status()"
      [editableWhileSaving]="editable()"
      [error]="error()"
      [readOnly]="readOnly()"
      [accept]="accept"
      [(checked)]="on"
      (act)="acts.push($event)"
    >
      <button type="button" class="extra">Extra</button>
    </app-settings-toggle-row>
    <app-settings-select-row
      class="select"
      label="Select"
      [status]="status()"
      [editableWhileSaving]="editable()"
      [options]="efforts"
      [(value)]="effort"
    />
    <app-settings-picker-row
      class="picker"
      label="Picker"
      [status]="status()"
      [readOnly]="readOnly()"
      [options]="efforts"
      [(value)]="effort"
    />
    <button
      appSettingsNavRow
      class="button"
      label="Button"
      (navigate)="went.push('button')"
    ></button>
    <a appSettingsNavRow class="link" href="#x" label="Link" (navigate)="went.push('link')"></a>
  `,
})
class Host {
  readonly description = signal<string | undefined>("About it");
  readonly status = signal<SettingsRowStatus | null | undefined>(undefined);
  readonly error = signal<string | null | undefined>(undefined);
  readonly readOnly = signal<string | boolean | undefined>(undefined);
  readonly modified = signal<string | undefined>(undefined);
  readonly usingDefault = signal(false);
  readonly pending = signal(false);
  readonly editable = signal(false);
  readonly on = signal(false);
  readonly effort = signal("low");
  readonly secret = signal("token");
  readonly efforts = [
    { value: "low", label: "Low" },
    { value: "high", label: "High" },
  ];
  readonly acts: boolean[] = [];
  readonly went: string[] = [];
  allowed = true;
  readonly accept = () => this.allowed;
}

let fixture: ComponentFixture<Host>;
let host: Host;
const find = <T extends HTMLElement>(selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;
const settle = async () => {
  await fixture.whenStable();
  await Promise.all(
    [...document.querySelectorAll("cds-select, cds-toggle")].map(
      (element) => (element as HTMLElementTagNameMap["cds-select"]).updateComplete,
    ),
  );
  await fixture.whenStable();
};
/** What Carbon does when somebody chooses the entry with this value. */
const select = (row: string, value: string) => {
  const list = find<HTMLElementTagNameMap["cds-select"]>(`${row} cds-select`);
  list.value = find<HTMLElementTagNameMap["cds-select-item"]>(
    `${row} cds-select-item[data-value="${value}"]`,
  ).value;
  list.dispatchEvent(
    new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: list.value } }),
  );
};
const shown = (row: string) => {
  const { value } = find<HTMLElementTagNameMap["cds-select"]>(`${row} cds-select`);
  const entries = document.querySelectorAll<HTMLElementTagNameMap["cds-select-item"]>(
    `${row} cds-select-item`,
  );
  return [...entries].find((entry) => entry.value === value)?.dataset["value"];
};

beforeEach(async () => {
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(fixture.nativeElement);
  await settle();
});

afterEach(() => fixture.destroy());

describe("the focus of a settings select", () => {
  it("waits until a new one is drawn", async () => {
    const added = TestBed.createComponent(SettingsSelect);
    added.componentRef.setInput("options", host.efforts);
    added.componentRef.setInput("value", "low");
    document.body.append(added.nativeElement);
    added.detectChanges();
    const list = (added.nativeElement as HTMLElement).querySelector("cds-select")!;
    const focus = vi.spyOn(list, "focus");

    added.componentInstance.focus({ preventScroll: true });
    expect(focus).not.toHaveBeenCalled();
    await list.updateComplete;
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });

    added.componentInstance.focus();
    expect(focus).toHaveBeenCalledTimes(2);
    added.destroy();
  });
});

describe("a settings row", () => {
  it("keeps the identity that search, links and the inventory look for", () => {
    const row = find(".plain");
    expect(row.id).toBe("local.sidebarLiveActivity");
    expect(row.matches(".settings-row[data-settings-info]")).toBe(true);
    expect(document.getElementById("local.sidebarLiveActivity-title")?.textContent.trim()).toBe(
      "Plain",
    );
    expect(find(".markup").hasAttribute("id")).toBe(false);
    expect(find(".markup .settings-row__title").hasAttribute("id")).toBe(false);
    expect(find(".toggle").id).toBe("local.sessionDeleteConfirm");
  });

  it("takes text or markup, and a place for its control", () => {
    expect(find(".markup .settings-row__title").innerHTML).toContain("<b>label</b>");
    expect(find(".markup .settings-row__desc").textContent).toBe("Rich description");
    expect(find(".plain .settings-row__desc").textContent).toBe("About it");
    expect(find(".plain").matches(".settings-row--stacked-on-narrow.settings-row--nested")).toBe(
      true,
    );
    expect(find(".markup").classList).toContain("settings-row--stacked");
  });

  it("shows and speaks what happens to a change", async () => {
    expect(find(".plain [role=status]")).toBeNull();
    host.status.set("saving");
    await settle();
    expect(find(".plain .settings-row__status").dataset["status"]).toBe("saving");
    expect(find(".plain [role=status]").textContent).not.toBe("");
    const live = find(".plain [role=status]");
    host.status.set("saved");
    await settle();
    expect(find(".plain .settings-row__status").dataset["status"]).toBe("saved");
    expect(find(".plain [role=status]")).toBe(live);
    host.status.set(null);
    await settle();
    expect(find(".plain .settings-row__status")).toBeNull();
    expect(live.textContent).toBe("");
  });

  it("puts an error in the place of the description", async () => {
    expect(find(".plain .settings-row__error")).toBeNull();
    host.error.set(null);
    await settle();
    const alert = find(".plain .settings-row__error");
    expect([alert.getAttribute("role"), alert.textContent]).toEqual(["alert", ""]);
    host.error.set("Not saved");
    await settle();
    expect(find(".plain .settings-row__error")).toBe(alert);
    expect(alert.textContent).toBe("Not saved");
    expect(alert.parentElement?.contains(find(".plain .settings-row__desc"))).toBe(true);
    expect(find(".plain .settings-row__text--failed")).not.toBeNull();
  });

  it("marks a modified value and a default, and says why it is read-only", async () => {
    host.modified.set("Unsaved");
    host.usingDefault.set(true);
    host.readOnly.set("Set elsewhere");
    await settle();
    expect(find(".plain .settings-row__modified").textContent).toBe("Unsaved");
    expect(find(".plain .settings-row__control").classList).toContain("cfg-default-control");
    expect(find(".plain .settings-row__locked").textContent).toBe("Set elsewhere");
    host.readOnly.set(true);
    await settle();
    expect(find(".plain .settings-row__locked")).toBeNull();
    expect(find<HTMLElementTagNameMap["cds-select"]>(".plain cds-select").readonly).toBe(true);
  });

  it("takes the control out of reach while its value loads", async () => {
    host.pending.set(true);
    await settle();
    const control = find(".plain .settings-row__control");
    expect(control.hasAttribute("inert")).toBe(true);
    expect(control.getAttribute("aria-busy")).toBe("true");
  });
});

describe("the controls in a row", () => {
  it("take their name from it", () => {
    expect(find<HTMLElementTagNameMap["cds-select"]>(".plain cds-select").labelText).toBe("Plain");
    expect(find(".plain input").getAttribute("aria-label")).toBe("Plain");
  });

  it("change nothing while the row is saving, read-only or refuses", async () => {
    const list = find<HTMLElementTagNameMap["cds-select"]>(".plain cds-select");
    const tryAll = async () => {
      select(".plain", "high");
      await settle();
      expect([host.effort(), shown(".plain")]).toEqual(["low", "low"]);
    };
    host.status.set("saving");
    await settle();
    await tryAll();
    const secret = find<HTMLInputElement>(".plain input");
    expect([secret.readOnly, secret.disabled]).toEqual([true, false]);
    const key = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    list.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    list.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    host.status.set(null);
    host.readOnly.set(true);
    await settle();
    await tryAll();
    host.readOnly.set(false);
    host.allowed = false;
    await settle();
    await tryAll();
    host.allowed = true;
    select(".plain", "high");
    await settle();
    expect(host.effort()).toBe("high");
  });
});

describe("a toggle row", () => {
  it("switches wherever it is clicked, but not from its other controls", async () => {
    find(".toggle .settings-row__title").click();
    await settle();
    expect([host.on(), host.acts]).toEqual([true, [true]]);
    find(".extra").click();
    await settle();
    expect(host.on()).toBe(true);
    host.allowed = false;
    find(".toggle").click();
    await settle();
    expect([host.on(), host.acts]).toEqual([true, [true, false]]);
  });

  it("holds while it is saving or read-only", async () => {
    host.status.set("saving");
    await settle();
    find(".toggle").click();
    expect(host.acts).toEqual([]);
    host.status.set(null);
    host.readOnly.set("Set elsewhere");
    await settle();
    find(".toggle").click();
    expect([host.on(), host.acts]).toEqual([false, []]);
    expect(find(".toggle app-switch").getAttribute("aria-busy")).toBeNull();
    expect(find<HTMLElementTagNameMap["cds-toggle"]>(".toggle cds-toggle").labelText).toBe(
      "Toggle. Set elsewhere",
    );
  });
});

describe("a row whose newest change counts", () => {
  it("shows that it is saving and still takes changes", async () => {
    host.status.set("saving");
    host.editable.set(true);
    await settle();
    expect(find(".toggle .settings-row__status").dataset["status"]).toBe("saving");
    expect(find(".toggle").classList).not.toContain("settings-row--held");
    find(".toggle").click();
    select(".select", "high");
    await settle();
    expect([host.on(), host.effort(), shown(".select")]).toEqual([true, "high", "high"]);
  });
});

describe("a select or picker row", () => {
  it("stores the choice", async () => {
    select(".select", "high");
    await settle();
    expect(host.effort()).toBe("high");
    expect(find<HTMLElementTagNameMap["cds-select"]>(".select cds-select").labelText).toBe(
      "Select",
    );
  });

  it("takes no choice from the picker while saving", async () => {
    const choose = async () => {
      find<HTMLElement>(".picker button").click();
      await settle();
      const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
      options.find((option) => option.textContent.includes("High"))!.click();
      await settle();
    };
    host.status.set("saving");
    await settle();
    await choose();
    expect(host.effort()).toBe("low");
    host.status.set(null);
    await settle();
    await choose();
    expect(host.effort()).toBe("high");
    host.readOnly.set(true);
    await settle();
    const trigger = find<HTMLButtonElement>(".picker button");
    trigger.click();
    await settle();
    expect([trigger.getAttribute("aria-disabled"), trigger.ariaExpanded]).toEqual([
      "true",
      "false",
    ]);
  });
});

describe("a row that leads somewhere", () => {
  it("leaves other tabs and windows to the browser", () => {
    const click = (selector: string, init: MouseEventInit = {}) => {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
      find(selector).dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(find(".button").getAttribute("type")).toBe("button");
    expect(find(".link").hasAttribute("type")).toBe(false);
    click(".button");
    expect(click(".link")).toBe(true);
    document.addEventListener("click", (event) => event.preventDefault(), { once: true });
    click(".link", { metaKey: true });
    expect(host.went).toEqual(["button", "link"]);
  });
});
