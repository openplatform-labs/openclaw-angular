import { fakeStore } from "../testing/fake-store";
import { all, mountPart, one, texts } from "../testing/mount-part";
import { UsagePhoneActions } from "./phone-actions";

it("has refresh and the exports in one menu, and shows that one of them runs", async () => {
  const store = fakeStore();
  const { settle } = await mountPart(UsagePhoneActions, {}, store.providers);
  const trigger = one<HTMLButtonElement>(document, ".usage-phone-actions__trigger");
  const items = () => all<HTMLButtonElement>(document, ".usage-phone-actions [role='menuitem']");
  const open = async () => {
    if (trigger.getAttribute("aria-expanded") !== "true") {
      trigger.click();
      await settle();
    }
  };
  await open();
  expect(texts(document, ".usage-phone-actions .oc-menu-item__label")).toEqual([
    "Refresh",
    "Sessions CSV",
    "Daily CSV",
    "JSON",
  ]);
  items()[0]!.click();
  expect(store.refresh).toHaveBeenCalledOnce();
  await settle();
  await open();
  items()[2]!.click();
  expect(store.export).toHaveBeenCalledExactlyOnceWith("daily-csv");

  store.manualRefreshPending.set(true);
  store.report.canExport.set({ sessionsCsv: false, dailyCsv: false, json: true });
  await settle();
  expect(trigger.getAttribute("aria-busy")).toBe("true");
  expect(trigger.disabled).toBe(false);
  await open();
  items()[0]!.click();
  expect(store.refresh).toHaveBeenCalledOnce();
  expect(items().map((item) => item.disabled)).toEqual([false, true, true, false]);
  expect(items()[0]!.getAttribute("aria-disabled")).toBe("true");
});
