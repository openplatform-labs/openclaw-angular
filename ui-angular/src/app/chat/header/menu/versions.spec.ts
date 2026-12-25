import { describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  ChatSessionVersionsMobile,
  type ChatSessionVersionsMobileProps,
} from "./chat-session-versions-mobile";
import { mountPart } from "./testing/mount";
import { mountPaneHeader } from "./testing/pane-fixture";
import { versionMenuEntries } from "./versions-menu";

prepareJsdomForPopovers();

const branch = (leafEntryId: string, headline: string, active = false, messageCount = 2) => ({
  leafEntryId,
  headline,
  active,
  messageCount,
});

describe("the versions on a phone", () => {
  async function mount(patch: Partial<ChatSessionVersionsMobileProps>) {
    let versions: ChatSessionVersionsMobileProps = {
      scopeKey: "connection/main/session-a",
      branches: [],
      query: { status: "ready" },
      branchSwitchDisabledReason: null,
      onBranchSelect: vi.fn(),
      ...patch,
    };
    const view = await mountPart(ChatSessionVersionsMobile, { versions });
    return {
      ...view,
      radios: () => [...view.root.querySelectorAll<HTMLButtonElement>('[role="radio"]')],
      change: (next: Partial<ChatSessionVersionsMobileProps>) => {
        versions = { ...versions, ...next };
        return view.update({ versions });
      },
    };
  }

  it("keep their order while one is chosen, and start again for another session", async () => {
    const current = branch("current", "Current work", true, 4);
    const earlier = branch("earlier", "Earlier idea");
    const onBranchSelect = vi.fn();
    const view = await mount({ branches: [current, earlier], onBranchSelect });
    const [first, second] = view.radios();
    first?.focus();
    first?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(second);
    expect(onBranchSelect).toHaveBeenCalledExactlyOnceWith("earlier");
    expect(first?.getAttribute("aria-checked")).toBe("true");
    await view.change({
      branches: [
        { ...earlier, active: true },
        { ...current, active: false },
      ],
    });
    expect(view.radios()).toEqual([first, second]);
    expect(second?.getAttribute("aria-checked")).toBe("true");
    expect(first?.textContent).toContain("Current work");
    await view.change({ scopeKey: "connection/main/session-b", branches: [earlier] });
    expect(view.radios()).toHaveLength(1);
    expect(view.root.textContent).toContain("Saved copies of this conversation");
  });

  it("are not called missing before the gateway answered", async () => {
    const onBranchSelect = vi.fn();
    const onRetry = vi.fn();
    const view = await mount({ query: { status: "loading" }, onBranchSelect, onRetry });
    expect(view.need('[role="status"]').getAttribute("aria-busy")).toBe("true");
    expect(view.root.textContent).not.toContain("No earlier versions yet.");
    await view.change({ query: { status: "error", message: "Connection lost." } });
    expect(view.text('[role="alert"]')).toContain("Connection lost.");
    expect(view.root.textContent).not.toContain("No earlier versions yet.");
    view.need('[role="alert"] button').click();
    expect(onRetry).toHaveBeenCalledOnce();
    await view.change({ query: { status: "ready" } });
    expect(view.root.textContent).toContain("No earlier versions yet.");
    const reason = "Administrator access is required to switch versions.";
    await view.change({
      branches: [branch("earlier", "Earlier idea")],
      branchSwitchDisabledReason: reason,
    });
    const [radio] = view.radios();
    radio?.click();
    expect(radio?.getAttribute("aria-disabled")).toBe("true");
    expect(view.root.textContent).toContain(reason);
    expect(onBranchSelect).not.toHaveBeenCalled();
  });
});

describe("the versions in the menu", () => {
  it("say why the list is not there", () => {
    const base = { branches: [], disabledReason: null, onSelect: vi.fn() };
    const ids = (entries: ReturnType<typeof versionMenuEntries>) =>
      entries.map(({ id }) => id);
    expect(ids(versionMenuEntries({ ...base, query: { status: "loading" } }))).toEqual([
      "versions-help",
      "versions-status",
    ]);
    expect(
      ids(
        versionMenuEntries({
          ...base,
          disabledReason: "Busy",
          onRetry: vi.fn(),
          query: { status: "error", message: "Offline" },
        }),
      ),
    ).toEqual(["versions-help", "versions-disabled", "versions-error", "versions-retry"]);
  });

  it.each([false, true])("are asked for when they are shown, compact=%s", async (narrow) => {
    const pane = await mountPaneHeader({ viewport: { narrow } });
    const change = pane.panels.onHeaderVersionsOpenChange;
    await pane.menu();
    expect(change).not.toHaveBeenCalledWith(true, expect.anything());
    await pane.choose(narrow ? "compact:open-versions" : "submenu:versions");
    expect(change).toHaveBeenLastCalledWith(true, expect.any(Function));
    // The pane closes the menu when the account changes.
    const close: unknown = change.mock.lastCall?.[1];
    if (typeof close !== "function") {
      throw new Error("The versions cannot be closed");
    }
    close();
    await pane.refresh();
    expect(pane.need(".chat-header-session-menu__trigger").getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(change.mock.lastCall?.[0]).toBe(false);
  });
});
