import { Component, computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { DesktopSizingMode } from "@ui/components/desktop/desktop-panel-state.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { DesktopSizing, DesktopSizingMenu } from "./desktop-sizing";
import "../testing/register-texts";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

@Component({
  imports: [DesktopSizing, DesktopSizingMenu],
  template: `
    <select appDesktopSizing [options]="options()"></select>
    <app-desktop-sizing-menu [options]="options()" />
  `,
})
class Host {
  readonly mode = signal<DesktopSizingMode>("match");
  readonly canResize = signal(true);
  readonly onChange = vi.fn((mode: DesktopSizingMode) => this.mode.set(mode));
  readonly options = computed(() => ({
    mode: this.mode(),
    canResize: this.canResize(),
    onChange: this.onChange,
  }));
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => root.remove());
  TestBed.tick();
  return { root, host: fixture.componentInstance, select: root.querySelector("select")! };
}

// From desktop-sizing.browser.test.tsx of ui/src.
it("cancels retained Match through the list before authentication completes", () => {
  const { host, select } = mount();
  host.canResize.set(false);
  TestBed.tick();
  expect(select.hasAttribute("title")).toBe(false);
  expect(select.querySelector('option[value="match"]')?.getAttribute("title")).toContain(
    "Match requires",
  );
  expect(select.value).toBe("match");
  expect(select.selectedOptions[0]?.disabled).toBe(true);
  expect(select.dataset["sizingLabels"]?.split("\n")).toHaveLength(3);

  select.value = "fit";
  select.dispatchEvent(new Event("change", { bubbles: true }));
  TestBed.tick();
  expect(host.onChange).toHaveBeenCalledExactlyOnceWith("fit");
  expect(select.value).toBe("fit");
  // Without the right to resize, the option goes away with the choice.
  expect(select.querySelector('option[value="match"]')).toBeNull();
  host.canResize.set(true);
  TestBed.tick();
  expect(select.value).toBe("fit");
});

it("cancels retained Match through the menu before authentication completes", async () => {
  const { root, host } = mount();
  host.canResize.set(false);
  TestBed.tick();
  const trigger = root.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;
  expect(trigger.textContent).toContain("Match");
  trigger.focus();
  trigger.click();
  TestBed.tick();
  const entries = [...root.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
  const find = (name: string) => entries.find((entry) => entry.textContent.trim() === name)!;
  expect(find("Match").getAttribute("aria-checked")).toBe("true");
  expect(find("Match").matches(':disabled, [aria-disabled="true"]')).toBe(true);
  find("Match").click();
  expect(host.onChange).not.toHaveBeenCalled();
  find("Fit").click();
  TestBed.tick();
  expect(host.onChange).toHaveBeenCalledExactlyOnceWith("fit");
  expect(trigger.textContent).toContain("Fit");
  await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("shows the size that the panel has, not one that it did not take", () => {
  const { host, select } = mount();
  host.onChange.mockImplementation(() => {});
  host.mode.set("fit");
  TestBed.tick();
  select.value = "actual";
  select.dispatchEvent(new Event("change", { bubbles: true }));
  host.canResize.set(false);
  TestBed.tick();
  expect(host.onChange).toHaveBeenCalledExactlyOnceWith("actual");
  expect(select.value).toBe("fit");
});
