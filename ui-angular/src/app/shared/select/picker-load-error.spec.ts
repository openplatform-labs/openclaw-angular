import { Component, viewChild } from "@angular/core";
import { DeferBlockBehavior, DeferBlockState, TestBed } from "@angular/core/testing";
import { clickOn, type Page, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { EmojiPicker } from "./emoji-picker";
import { MultiSelect } from "./multi-select";
import { type PickerOption, SelectPicker } from "./select-picker";

prepareJsdomForPopovers();

@Component({
  imports: [EmojiPicker, MultiSelect, SelectPicker],
  template: `
    <openclaw-select-picker label="Model" [options]="models" />
    <openclaw-multi-select label="Fallbacks" [options]="models" [value]="[]" />
    <openclaw-emoji-picker
      label="Emoji"
      searchLabel="Search"
      gridLabel="Emoji"
      emptyLabel="None"
      [favorites]="[]"
    />
  `,
})
class Host {
  readonly picker = viewChild.required(SelectPicker);
  readonly multi = viewChild.required(MultiSelect);
  protected readonly models = Array.from({ length: 600 }, (_, index): PickerOption => ({
    value: `model-${index}`,
    label: `Model ${index}`,
  }));
}

let page: Page<Host>;
const reach = vi.fn(() => new Promise<Response>(() => {}));
beforeEach(async () => {
  reach.mockClear();
  vi.stubGlobal("fetch", reach);
  TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
  page = await renderPage(Host);
});
afterEach(() => {
  page.fixture.destroy();
  vi.unstubAllGlobals();
});

async function openWithoutCode(open: () => void): Promise<HTMLButtonElement> {
  open();
  await page.settle();
  const [block] = await page.fixture.getDeferBlocks();
  await block!.render(DeferBlockState.Error);
  await page.settle();
  const message = page.get("app-picker-load-error");
  expect(message.querySelector('[role="status"]')?.textContent).toContain(
    "could not be downloaded",
  );
  const button = message.querySelector("button")!;
  expect(button.textContent.trim()).toBe("Reload");
  return button;
}

it("offers a reload when the code of a long list does not arrive", async () => {
  const button = await openWithoutCode(() => page.host.picker().open());
  expect(reach).not.toHaveBeenCalled();
  button.click();
  // A reload waits until the page can be reached.
  await vi.waitFor(() => expect(reach).toHaveBeenCalled());
});

it("does so for several choices", async () => {
  await openWithoutCode(() => page.host.multi().open());
});

it("does so for the emoji", async () => {
  await openWithoutCode(() => clickOn(page.get("openclaw-emoji-picker .trigger")));
});
