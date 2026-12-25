import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { CdsDatePicker, CdsDatePickerInput } from "./elements/date-picker";
import { CdsDropdown, CdsDropdownItem } from "./elements/dropdown";
import { CdsPagination } from "./elements/pagination";
import { CdsSelect, CdsSelectItem } from "./elements/select";
import { CdsTab, CdsTabs } from "./elements/tabs";
import { prepareJsdomForCarbon } from "./testing/jsdom";

prepareJsdomForCarbon();

@Component({
  imports: [
    CdsDatePicker,
    CdsDatePickerInput,
    CdsDropdown,
    CdsDropdownItem,
    CdsPagination,
    CdsSelect,
    CdsSelectItem,
    CdsTab,
    CdsTabs,
  ],
  template: `
    <cds-select labelText="Model" [(value)]="chosen">
      <cds-select-item value="" label="Default">Default</cds-select-item>
      @for (id of ids(); track id) {
        <cds-select-item [value]="id" [label]="id">{{ id }}</cds-select-item>
      }
    </cds-select>
    <cds-dropdown titleText="Model" [(value)]="chosen">
      @for (id of ids(); track id) {
        <cds-dropdown-item [value]="id">{{ id }}</cds-dropdown-item>
      }
    </cds-dropdown>
    <cds-tabs [(value)]="chosen">
      @for (id of ids(); track id) {
        <cds-tab [value]="id">{{ id }}</cds-tab>
      }
    </cds-tabs>
    <cds-pagination [totalItems]="100" [(page)]="page" [(pageSize)]="pageSize">
      <cds-select-item value="10">10</cds-select-item>
      <cds-select-item value="20">20</cds-select-item>
    </cds-pagination>
    <cds-date-picker [(value)]="date"><cds-date-picker-input kind="single" /></cds-date-picker>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly ids = signal(["a", "b", "c"]);
  readonly chosen = signal("b");
  readonly page = signal(3);
  readonly pageSize = signal(10);
  readonly date = signal("");
}

describe("Carbon lists and pickers", () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let root: HTMLElement;

  const settle = async () => {
    await fixture.whenStable();
    // One round for the options, one for the list that compares its value again.
    for (let round = 0; round < 3; round += 1) {
      await new Promise((resolve) => setTimeout(resolve));
      for (const child of root.querySelectorAll("*")) {
        await (child as { updateComplete?: Promise<boolean> }).updateComplete;
      }
    }
  };
  const shown = () => ({
    select: root.querySelector("cds-select")?.shadowRoot?.querySelector("select")
      ?.selectedOptions[0]?.label,
    dropdown: root.querySelector("cds-dropdown-item[selected]")?.getAttribute("value"),
    tab: root.querySelector("cds-tab[selected]")?.getAttribute("value"),
  });

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    await settle();
  });

  it("selects an option that is rendered together with its list", () => {
    expect(shown()).toEqual({ select: "b", dropdown: "b", tab: "b" });
  });

  it("selects an option that arrives after its list", async () => {
    host.ids.set([]);
    host.chosen.set("d");
    await settle();
    expect(shown().dropdown).toBeUndefined();

    host.ids.set(["c", "d"]);
    await settle();
    expect(shown()).toEqual({ select: "d", dropdown: "d", tab: "d" });
  });

  it("keeps the selection when options move or go", async () => {
    host.ids.set(["c", "b"]);
    await settle();
    expect(shown()).toEqual({ select: "b", dropdown: "b", tab: "b" });
  });

  it("shows an option with an empty value in a select", async () => {
    host.chosen.set("");
    await settle();
    expect(shown().select).toBe("Default");
  });

  it("goes back to page 1 in the signal too when the page size changes", async () => {
    // Stands for picking 20 in the inner select.
    const sizes = root.querySelector("cds-pagination")?.shadowRoot?.querySelector("cds-select");
    if (!sizes) throw new Error("No page sizes");
    expect(host.page()).toBe(3);
    sizes.dispatchEvent(
      new CustomEvent("cds-select-selected", {
        bubbles: true,
        composed: true,
        detail: { value: "20" },
      }),
    );
    await settle();
    expect([host.page(), host.pageSize()]).toEqual([1, 20]);
  });

  it("writes the picked dates, not those before the event", () => {
    const pick = (...selectedDates: Date[]) =>
      root
        .querySelector("cds-date-picker")
        ?.dispatchEvent(new CustomEvent("cds-date-picker-changed", { detail: { selectedDates } }));
    pick(new Date(2026, 11, 10));
    expect(host.date()).toBe("2026-12-10");
    pick(new Date(2026, 11, 10), new Date(2027, 0, 2, 23, 59));
    expect(host.date()).toBe("2026-12-10/2027-01-02");
    pick();
    expect(host.date()).toBe("");
  });
});
