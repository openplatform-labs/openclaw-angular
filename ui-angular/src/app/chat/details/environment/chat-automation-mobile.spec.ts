import { signal } from "@angular/core";
import { compactCronJobFixture, createCronJob } from "@ui/test-helpers/cron.ts";
import { expect, it, vi } from "vitest";
import { flush } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { provideDetailsContext } from "../shell/testing/details-fixture";
import { screen, words } from "../shell/testing/screen";
import { SessionAutomationMobileList } from "./chat-automation-mobile";
import {
  AutomationReadError,
  type SessionAutomationInventory,
} from "./session-automation-inventory";

/** Port of ui/src/pages/chat/components/chat-automation-mobile.test.tsx. */
function mountInventory(retained: boolean, failure?: AutomationReadError) {
  provideDetailsContext();
  const job = compactCronJobFixture(createCronJob("digest", "Weekly digest", { enabled: false }));
  const connected = signal(failure !== undefined);
  const refresh = vi.fn(async () => undefined);
  const inventory: SessionAutomationInventory = {
    jobs: signal(retained ? [job] : []),
    total: signal(retained ? 1 : 0),
    hasMore: signal(false),
    loading: signal(false),
    loaded: signal(retained),
    canChange: () => false,
    pendingAction: signal(undefined),
    failedAction: signal(undefined),
    changeEnabled: async () => undefined,
    connected,
    available: signal(true),
    readable: signal(true),
    denied: signal(failure?.readDenied === true),
    error: signal(failure !== undefined),
    read: signal({ pending: false, error: failure }),
    refresh,
    loadMore: async () => undefined,
  };
  const open = vi.fn();
  const view = mountView(
    SessionAutomationMobileList,
    { inventory, basePath: "" },
    { outputs: { openAutomation: open } },
  );
  return { ...screen(view.host), connected, refresh, open };
}

it.each([false, true])("explains offline inventory with retained rows: %s", (retained) => {
  const view = mountInventory(retained);
  const notice =
    "You’re disconnected from the Gateway. Any automations shown are from an earlier connection.";
  expect(words(view.get("status"))).toBe(notice);
  expect(view.all("link", /Weekly digest/u)).toHaveLength(retained ? 1 : 0);
  expect(view.query("button", "Retry")).toBeNull();
  expect(view.refresh).not.toHaveBeenCalled();
  view.connected.set(true);
  flush();
  expect(view.texts(notice)).toBe(0);
});

it("describes a failed refresh as a list read while preserving rows and Retry", () => {
  const view = mountInventory(true, new AutomationReadError("Synthetic list read failure", false));
  expect(view.texts("Couldn’t load the latest automation list.")).toBe(1);
  view.link(/Weekly digest/u).click();
  expect(view.open).toHaveBeenCalledExactlyOnceWith("digest");
  view.button("Retry").click();
  expect(view.refresh).toHaveBeenCalledOnce();
});
