import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { CronJobsPagination } from "./cron-jobs-pagination";

prepareJsdomForCarbon();

async function render(inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(CronJobsPagination);
  const set = async (values: Record<string, unknown>) => {
    Object.entries(values).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    await fixture.whenStable();
  };
  await set({ shown: 20, total: 45, hasMore: true, ...inputs });
  const more = vi.fn();
  fixture.componentInstance.loadMore.subscribe(more);
  const root = fixture.nativeElement as HTMLElement;
  return { root, set, more, button: () => root.querySelector("cds-button") };
}

it("asks for more, but not while something loads", async () => {
  const { root, set, more, button } = await render({});
  expect(root.textContent).toContain("20 of 45");
  button()!.click();
  expect(more).toHaveBeenCalledOnce();
  await set({ loadingMore: true });
  expect(button()!.disabled).toBe(true);
  button()!.click();
  await set({ loadingMore: false, loading: true });
  expect(button()!.disabled).toBe(true);
  button()!.click();
  expect(more).toHaveBeenCalledOnce();
});

it("keeps both labels in place and hides one of them", async () => {
  const { root, set } = await render({});
  const hidden = () => [...root.querySelectorAll(".labels > *")].map((label) => label.className);
  expect(hidden()).toEqual(["", "off"]);
  await set({ loadingMore: true });
  expect(hidden()).toEqual(["off", ""]);
});

it("has no button at the end, and never counts more than it shows", async () => {
  const { root, button } = await render({ shown: 3, total: 2, hasMore: false });
  expect(button()).toBeNull();
  expect(root.textContent).toContain("3 of 3");
});
