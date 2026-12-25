import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { overlaySettled } from "../../../shared/floating/testing/popover-dom";
import { installToasts } from "../state/testing/page-root";
import {
  type Adjust,
  answerMediaQueries,
  eventually,
  openAgentsPage,
  type OpenPage,
  prepareDom,
  settle,
  texts,
} from "../testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

const items = () => [...document.querySelectorAll<HTMLElement>("[role='menuitem']")];
const item = (name: string) => {
  const found = items().find((entry) => texts([entry])[0] === name);
  if (!found) {
    throw new Error(`No item "${name}" among: ${texts(items())}`);
  }
  return found;
};
async function choose(name: string): Promise<void> {
  item(name).click();
  await overlaySettled();
  await settle();
}
async function openMenu(page: OpenPage): Promise<HTMLElement> {
  const trigger = page.get(".agents-page-menu__trigger");
  trigger.click();
  await overlaySettled();
  await settle();
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  return trigger;
}
const phone = () => answerMediaQueries((query) => query.includes("max-width"));
const withoutRights: Adjust = (page) => ({
  ...page,
  access: { ...page.access, canCreateAgent: false, canUpdateConfig: false, canDeleteAgent: false },
});

describe("the toolbar", () => {
  it("holds refresh and creation, and the menu the rest", async () => {
    const onRefresh = vi.fn();
    const onCreateAgent = vi.fn();
    const page = await openAgentsPage({
      adjust: (view) => ({ ...view, onRefresh, onCreateAgent }),
    });
    page.button("Refresh").click();
    expect(onRefresh).toHaveBeenCalledOnce();
    page.button("New agent").click();
    expect(onCreateAgent).toHaveBeenCalledOnce();
    await openMenu(page);
    expect(texts(items())).toEqual(["Copy ID", "Default", "Pin to switcher", "Delete"]);
  });

  it("waits for the list of agents", async () => {
    const onCreateAgent = vi.fn();
    const list = Promise.withResolvers<null>();
    const page = await openAgentsPage({
      adjust: (view) => ({ ...view, onCreateAgent, listRead: list.promise }),
    });
    expect(page.button("Refresh").getAttribute("aria-busy")).toBe("true");
    expect(page.button("New agent").disabled).toBe(true);
    page.button("New agent").click();
    expect(onCreateAgent).not.toHaveBeenCalled();
    list.resolve(null);
    await eventually(() => expect(page.button("New agent").disabled).toBe(false));
    expect(page.button("Refresh").getAttribute("aria-busy")).not.toBe("true");
  });

  it("does not offer what the reader may not do", async () => {
    const page = await openAgentsPage({ adjust: withoutRights });
    expect(page.findButton("New agent")).toBeNull();
    expect(page.query("#agents-tab-overview")).not.toBeNull();
    await openMenu(page);
    expect(texts(items())).toEqual(["Copy ID", "Pin to switcher"]);
  });
});

describe("on a phone", () => {
  it("has everything in the menu", async () => {
    phone();
    const onCreateAgent = vi.fn();
    const onRefresh = vi.fn();
    const page = await openAgentsPage({
      adjust: (view) => ({ ...view, onRefresh, onCreateAgent }),
    });
    expect(page.findButton("New agent")).toBeNull();
    expect(page.findButton("Refresh")).toBeNull();
    await openMenu(page);
    expect(texts(items())).toEqual([
      "New agent",
      "Copy ID",
      "Default",
      "Pin to switcher",
      "Delete",
      "Refresh",
    ]);
    await choose("New agent");
    expect(onCreateAgent).toHaveBeenCalledOnce();
    await openMenu(page);
    await choose("Refresh");
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("keeps personal actions and refresh without rights, and refresh without an agent", async () => {
    phone();
    const page = await openAgentsPage({ adjust: withoutRights });
    await openMenu(page);
    expect(texts(items())).toEqual(["Copy ID", "Pin to switcher", "Refresh"]);
    page.adjust((view) => ({ ...withoutRights(view), selectedAgentId: null }));
    expect(texts(items())).toEqual(["Refresh"]);
  });
});

describe("the menu", () => {
  it("says that a copy failed, beside it, and lets it be tried again", async () => {
    const toasts = installToasts();
    const writeText = vi
      .fn(async (_text: string) => undefined)
      .mockRejectedValueOnce(new Error("Clipboard unavailable"));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const previous = Object.getOwnPropertyDescriptor(document, "execCommand");
    const fallback = vi.fn(() => false);
    Object.defineProperty(document, "execCommand", { configurable: true, value: fallback });
    onTestFinished(() => {
      vi.unstubAllGlobals();
      if (previous) {
        Object.defineProperty(document, "execCommand", previous);
      } else {
        Reflect.deleteProperty(document, "execCommand");
      }
    });
    const onTogglePinnedAgent = vi.fn();
    const page = await openAgentsPage({ adjust: (view) => ({ ...view, onTogglePinnedAgent }) });
    const trigger = await openMenu(page);
    const copy = item("Copy ID");
    copy.click();
    await eventually(() =>
      expect(toasts()).toMatchObject([{ severity: "error", message: "Couldn’t copy. Try again." }]),
    );
    expect(toasts()[0]?.anchor).toBe(copy.closest("[role='menu']")?.querySelector(".toast-anchor"));
    expect(fallback).toHaveBeenCalledExactlyOnceWith("copy");
    expect(texts([copy])).toEqual(["Copy ID"]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    copy.click();
    await eventually(() =>
      expect(texts(copy.querySelectorAll("[role='status']"))).toEqual(["Copied"]),
    );
    expect(writeText.mock.calls).toEqual([["main"], ["main"]]);
    expect(toasts()).toHaveLength(1);
    await choose("Pin to switcher");
    expect(onTogglePinnedAgent).toHaveBeenCalledExactlyOnceWith("main");
    await openMenu(page);
    expect(texts(items())[0]).toBe("Copy ID");
  });

  it("deletes the agent once", async () => {
    const onDeleteAgent = vi.fn();
    const page = await openAgentsPage({ adjust: (view) => ({ ...view, onDeleteAgent }) });
    await openMenu(page);
    await choose("Delete");
    expect(onDeleteAgent).toHaveBeenCalledExactlyOnceWith("main");
    page.adjust((view) => ({ ...view, onDeleteAgent, deletingAgent: true }));
    const trigger = await openMenu(page);
    expect(trigger.getAttribute("aria-busy")).toBe("true");
    const deletion = item("Delete");
    expect(deletion.getAttribute("aria-busy")).toBe("true");
    expect(deletion.querySelector("app-spinner")).not.toBeNull();
    deletion.click();
    expect(onDeleteAgent).toHaveBeenCalledOnce();
  });

  it("makes another agent the default one and follows the list", async () => {
    const write = Promise.withResolvers<undefined>();
    const onSetDefault = vi.fn(() => write.promise);
    let defaultId = "main";
    const adjust: Adjust = (view) => ({
      ...view,
      onSetDefault,
      readData: () => {
        const data = view.readData();
        return { ...data, agentsList: { ...data.agentsList!, defaultId } };
      },
    });
    const page = await openAgentsPage({ path: "/settings/agents/writer", adjust });
    await openMenu(page);
    await choose("Set default");
    expect(onSetDefault).toHaveBeenCalledExactlyOnceWith("writer");
    await openMenu(page);
    const saving = items()[1]!;
    expect(texts([saving])[0]).toMatch(/^Saving/u);
    saving.click();
    expect(onSetDefault).toHaveBeenCalledOnce();
    defaultId = "writer";
    write.resolve(undefined);
    await settle();
    page.adjust((view) => adjust(view));
    expect(texts(items())[1]).toBe("Default");
    item("Default").click();
    expect(onSetDefault).toHaveBeenCalledOnce();
  });
});
