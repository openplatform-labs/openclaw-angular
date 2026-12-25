import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { expect, it, vi } from "vitest";
import { button, press } from "../../../shared/dialogs/testing/dialog-dom";
import { typeInto } from "../../../shared/model/testing/carbon-fields";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import type { ConfigPageProps } from "../appearance-preferences/config-props";
import {
  required,
  selectedValue,
  selectValue,
} from "../appearance-preferences/testing/appearance-fixture";
import type { AccountPreferences, DevicePreferences } from "./notification-options";
import {
  accountPreferences,
  agentBoxes,
  agentCatalog,
  agentDialog,
  agentTriggers,
  renderWebPush,
  tick,
  webPush,
} from "./testing/web-push-fixture";

type View = ReturnType<typeof renderWebPush>;

const withAgents = (agentIds: string[]): AccountPreferences => ({
  ...accountPreferences,
  agentIds,
});
const labels = (view: View) => agentTriggers(view.element).map((row) => row.textContent.trim());

async function open(view: View, index = 0): Promise<HTMLDialogElement> {
  agentTriggers(view.element)[index]!.click();
  flush();
  await view.dom.completeFrames();
  const dialog = agentDialog();
  if (!dialog) {
    throw new Error("The dialog did not open.");
  }
  return dialog;
}

const scopeOf = (dialog: Element) => required(dialog, "app-settings-select");
const box = (dialog: Element, name: string) => {
  const found = agentBoxes(dialog).get(name);
  if (!found) {
    throw new Error(`Missing agent ${name}`);
  }
  return found;
};
const save = (dialog: Element) => {
  button("Save", dialog).click();
  flush();
};
const search = (dialog: Element, text: string) => {
  typeInto(required(dialog, "cds-search"), text);
  flush();
};

it("shows a confirmed agent selection before an overlapping refresh finishes", () => {
  const refresh = createDeferred();
  const view = renderWebPush({ notificationAgents: { ...agentCatalog, agentsList: null } });
  expect(labels(view)).toEqual(["All agents", "Account default: All agents"]);
  view.update({ webPush: { ...webPush(), read: refresh.promise } });
  view.update({
    webPush: { ...webPush(withAgents(["research", "support"])), read: refresh.promise },
  });
  expect(labels(view)).toEqual(["2 selected", "Account default: 2 selected"]);
  refresh.resolve();
});

it.each([
  { ids: ["support-eu"], visible: "Support", full: "Support (support-eu)" },
  {
    ids: ["support-eu", "support-us"],
    visible: "2 selected",
    full: "Support (support-eu), Support (support-us)",
  },
  {
    ids: ["support-eu", "support-us", "research"],
    visible: "3 selected",
    full: "Support (support-eu), Support (support-us), Research",
  },
])("keeps summaries short and exact selections accessible: $visible", ({ ids, visible, full }) => {
  const view = renderWebPush({ webPush: webPush(withAgents(ids)) });
  const [account, device] = agentTriggers(view.element);
  expect(labels(view)).toEqual([visible, `Account default: ${visible}`]);
  expect(account?.getAttribute("aria-description")).toBe(full);
  expect(device?.getAttribute("aria-description")).toBe(`Account default: ${full}`);
});

it("chooses agent names, saves stable ids and reopens without changing other preferences", async () => {
  const onNotificationAgentsLoad = vi.fn();
  const onWebPushSetUserPreferences = vi.fn(async (user: AccountPreferences) =>
    view.update({ webPush: webPush(user) }),
  );
  const view = renderWebPush({ onWebPushSetUserPreferences, onNotificationAgentsLoad });
  const dialog = await open(view);
  expect(onNotificationAgentsLoad).toHaveBeenCalledOnce();
  expect(selectedValue(scopeOf(dialog))).toBe("all");
  expect(agentBoxes(dialog).size).toBe(0);
  selectValue(scopeOf(dialog), "specific");
  tick(box(dialog, "Research research"), true);
  save(dialog);
  expect(agentDialog()).toBeNull();
  expect(onWebPushSetUserPreferences).toHaveBeenCalledExactlyOnceWith(
    withAgents(["research"]),
    "agentIds",
  );
  await waitForSettled(() => expect(labels(view)[0]).toBe("Research"));

  const again = await open(view);
  expect(box(again, "Research research").checked).toBe(true);
  tick(box(again, "Support support-eu"), true);
  button("Cancel", again).click();
  flush();
  expect(agentDialog()).toBeNull();
  expect(onWebPushSetUserPreferences).toHaveBeenCalledOnce();
  expect(agentTriggers(view.element)[0]?.getAttribute("aria-description")).toBe("Research");
});

it("keeps inheritance, all agents and a nonempty selection distinct", async () => {
  const user = withAgents(["research"]);
  const onWebPushSetDevicePreferences = vi.fn(async (device: DevicePreferences) =>
    view.update({ webPush: webPush(user, device) }),
  );
  const view = renderWebPush({ webPush: webPush(user), onWebPushSetDevicePreferences });
  const dialog = await open(view, 1);
  expect(selectedValue(scopeOf(dialog))).toBe("inherit");
  selectValue(scopeOf(dialog), "specific");
  expect(button("Save", dialog)).toHaveProperty("disabled", true);
  expect(dialog.textContent).toContain("Choose at least one agent, or switch to All agents.");
  tick(box(dialog, "Research research"), true);
  expect(button("Save", dialog)).toHaveProperty("disabled", false);
  tick(box(dialog, "Research research"), false);
  expect(button("Save", dialog)).toHaveProperty("disabled", true);
  expect(onWebPushSetDevicePreferences).not.toHaveBeenCalled();
  selectValue(scopeOf(dialog), "all");
  save(dialog);
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith(
    { enabled: true, label: "phone", agentIds: [] },
    "agentIds",
  );
  await waitForSettled(() => expect(labels(view)[1]).toBe("All agents"));

  const again = await open(view, 1);
  expect(selectedValue(scopeOf(again))).toBe("all");
  selectValue(scopeOf(again), "inherit");
  save(again);
  expect(onWebPushSetDevicePreferences).toHaveBeenLastCalledWith(
    { enabled: true, label: "phone", agentIds: undefined },
    "agentIds",
  );
  await waitForSettled(() => expect(labels(view)[1]).toBe("Account default: Research"));
});

it("reuses the selection across searches and allows a replacement at the limit", async () => {
  const retained = Array.from({ length: 127 }, () => "unlisted");
  const ids = ["research", ...retained];
  const readFirst = vi.fn(() => "research");
  Object.defineProperty(ids, 0, { get: readFirst });
  const onWebPushSetUserPreferences = vi.fn(async () => undefined);
  const push = webPush(withAgents(ids));
  const view = renderWebPush({ webPush: push, onWebPushSetUserPreferences });
  const dialog = await open(view);
  expect(readFirst).toHaveBeenCalled();
  readFirst.mockClear();
  const unlisted = "unlisted Saved selection · not in the current list";
  search(dialog, "support");
  expect([...agentBoxes(dialog).keys()]).toEqual(["Support support-eu", "Support support-us"]);
  search(dialog, "");
  expect(box(dialog, unlisted).checked).toBe(true);
  expect(readFirst).not.toHaveBeenCalled();
  const research = box(dialog, "Research research");
  const support = box(dialog, "Support support-eu");
  expect(research.checked).toBe(true);
  expect(support.disabled).toBe(true);
  view.update({ webPush: { ...push, canManage: false } });
  expect(research.disabled).toBe(true);
  view.update({ webPush: push });
  expect(research.disabled).toBe(false);
  tick(research, false);
  expect(support.disabled).toBe(false);
  tick(support, true);
  expect(research.disabled).toBe(true);
  save(dialog);
  expect(onWebPushSetUserPreferences).toHaveBeenCalledWith(
    withAgents([...retained, "support-eu"]),
    "agentIds",
  );
});

it("retains saved agents that are not listed through a refresh and the submission", async () => {
  const onNotificationAgentsLoad = vi.fn();
  const onWebPushSetUserPreferences = vi.fn(async () => undefined);
  const list = agentCatalog.agentsList!;
  const view = renderWebPush({
    webPush: webPush(withAgents(["unlisted"])),
    notificationAgents: {
      ...agentCatalog,
      agentsLoading: true,
      agentsList: { ...list, agents: [] },
    },
    onNotificationAgentsLoad,
    onWebPushSetUserPreferences,
  });
  const dialog = await open(view);
  const unlisted = "unlisted Saved selection · not in the current list";
  expect(box(dialog, unlisted).checked).toBe(true);
  expect(dialog.textContent).toContain("Loading");
  view.update({
    notificationAgents: {
      ...agentCatalog,
      agentsList: null,
      agentsError: "Example catalog failure",
    },
  });
  expect(required(dialog, '[role="alert"]').textContent).toContain(
    "Couldn’t load available agents",
  );
  expect(box(dialog, unlisted).checked).toBe(true);
  onNotificationAgentsLoad.mockClear();
  button("Retry", dialog).click();
  expect(onNotificationAgentsLoad).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(required(dialog, ".agents"));

  const readId = vi.fn(() => "research");
  const listed = {
    get id() {
      return readId();
    },
    name: "Research",
  };
  view.update({
    notificationAgents: { ...agentCatalog, agentsList: { ...list, agents: [listed] } },
  });
  expect(dialog.querySelector('[role="alert"]')).toBeNull();
  readId.mockClear();
  search(dialog, "research");
  expect([...agentBoxes(dialog).keys()]).toEqual(["Research research"]);
  expect(readId).not.toHaveBeenCalled();
  tick(box(dialog, "Research research"), true);
  search(dialog, "nobody");
  expect(dialog.textContent).toContain("No matching agents");
  save(dialog);
  expect(onWebPushSetUserPreferences).toHaveBeenLastCalledWith(
    withAgents(["unlisted", "research"]),
    "agentIds",
  );
});

it("retires an unsaved selection with its page and connection", async () => {
  const onWebPushSetUserPreferences = vi.fn(async () => undefined);
  const view = renderWebPush({ onWebPushSetUserPreferences });
  const dialog = await open(view);
  selectValue(scopeOf(dialog), "specific");
  tick(box(dialog, "Research research"), true);
  const next = createDeferred<void>();
  view.update({ presentationRetired: () => next.promise });
  expect(agentDialog()).toBeNull();
  expect(onWebPushSetUserPreferences).not.toHaveBeenCalled();
});

type Selections = NonNullable<ConfigPageProps["webPush"]["agentSelections"]>;
const submitting = (user: Selections["user"], stored: string[] = []) => ({
  webPush: { ...webPush(withAgents(stored)), agentSelections: { user } },
});

it("shows what is being saved, for devices that follow the account too", async () => {
  const view = renderWebPush(submitting({ state: "pending", agentIds: ["research"] }));
  expect(labels(view)).toEqual(["Research", "Account default: Research"]);
  const status = view.row("notifications.account.agents").querySelector('[role="status"]');
  expect(status?.textContent).toContain("Saving");
  const dialog = await open(view);
  expect(required(dialog, ".note").textContent).toContain("Saving");
});

it("offers a choice that was refused again", async () => {
  const view = renderWebPush(submitting({ state: "failed", agentIds: ["research"] }));
  expect(labels(view)[0]).toBe("All agents");
  const dialog = await open(view);
  expect(box(dialog, "Research research").checked).toBe(true);
});

it("saves with Enter, closes with Escape and handles a refusal", async () => {
  const onWebPushSetUserPreferences = vi.fn(async () => {
    throw new Error("Refused");
  });
  const view = renderWebPush({
    webPush: webPush(withAgents(["research"])),
    onWebPushSetUserPreferences,
  });
  const dialog = await open(view);
  press("Enter", required(dialog, "cds-search"));
  flush();
  expect(onWebPushSetUserPreferences).toHaveBeenCalledOnce();
  expect(agentDialog()).toBeNull();
  const again = await open(view);
  press("Escape", again);
  flush();
  expect(agentDialog()).toBeNull();
  expect(onWebPushSetUserPreferences).toHaveBeenCalledOnce();
});
