import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SessionDiffOwner, SessionDiffProps } from "./session-diff-model";
import {
  advance,
  fileResult,
  flush,
  FRESH_PATCH,
  mountPanel,
  prepareDiffPage,
  result,
  SNAPSHOT_PATCH,
  waitFor,
} from "./testing/diff-page";

// Port of ui/src/pages/chat/components/session-diff-readiness.test.tsx.

type Loader = NonNullable<SessionDiffProps["loader"]>;

const SKELETON = "app-panel-loading-skeleton";
const ERROR = "app-inline-alert";
const owner = (sessionKey: string): SessionDiffOwner => ({ agentId: "main", sessionKey });

prepareDiffPage();

afterEach(async () => {
  vi.useRealTimers();
  await vi.dynamicImportSettled();
  vi.restoreAllMocks();
});

function setVisibility(visibility: { mockReturnValue(value: "hidden" | "visible"): unknown }) {
  return (value: "hidden" | "visible") => {
    visibility.mockReturnValue(value);
    document.dispatchEvent(new Event("visibilitychange"));
  };
}

describe("reading the changes of a session", () => {
  it("shows a skeleton only while a read runs whose answer is not there yet", async () => {
    const pending = Promise.withResolvers<SessionsDiffResult>();
    const { find, get, panel, update } = mountPanel();
    const busy = () => get(".session-diff").getAttribute("aria-busy");
    expect(find(SKELETON)).toBeNull();
    expect(busy()).toBe("false");

    update({ mobile: false, owner: owner("original"), loader: () => pending.promise });
    expect(get(SKELETON).textContent).toContain("");
    expect(busy()).toBe("true");
    pending.resolve({ ...fileResult(SNAPSHOT_PATCH), files: [], branch: "feature/pending" });
    await waitFor(() => expect(find(".session-diff__summary")).not.toBeNull());
    expect(find(SKELETON)).toBeNull();
    expect(busy()).toBe("false");

    const replacement = Promise.withResolvers<SessionsDiffResult>();
    update({ owner: owner("another"), loader: () => replacement.promise });
    expect(find(SKELETON)).not.toBeNull();
    expect(find(".session-diff__summary")).toBeNull();
    replacement.resolve(fileResult(FRESH_PATCH, "replacement.txt"));
    await waitFor(() => expect(panel.textContent).toContain("replacement"));

    update({
      loader: async () => {
        throw new Error("Diff unavailable");
      },
    });
    await waitFor(() => expect(find(ERROR)?.textContent).toContain("Diff unavailable"));
    expect(panel.textContent).not.toContain("replacement");
  });

  it.each(["resolve", "reject"])("waits with a read until it is on screen: %s", async (outcome) => {
    vi.useFakeTimers();
    const pending = Promise.withResolvers<SessionsDiffResult>();
    const loader = vi
      .fn<Loader>()
      .mockResolvedValueOnce(fileResult(SNAPSHOT_PATCH, "original.txt"))
      .mockReturnValueOnce(pending.promise);
    const { find, panel, update } = mountPanel({ owner: owner("original"), mobile: false, loader });
    await advance(0);
    expect(panel.textContent).toContain("original");
    update({ active: false, owner: owner("replacement") });
    await advance(0);
    expect(loader).toHaveBeenCalledTimes(1);

    update({ active: true });
    await advance(500);
    expect(loader).toHaveBeenCalledTimes(2);
    if (outcome === "reject") {
      pending.reject(new Error("Deferred diff unavailable"));
      await advance(0);
      expect(find(ERROR)?.textContent).toContain("Deferred diff unavailable");
    } else {
      pending.resolve(fileResult(SNAPSHOT_PATCH, "replacement.txt"));
      await advance(0);
      expect(panel.textContent).toContain("replacement");
    }
  });

  it("does not show the old files while another scope loads", async () => {
    const pending = Promise.withResolvers<SessionsDiffResult>();
    const loader = vi
      .fn<Loader>()
      .mockResolvedValueOnce(fileResult(SNAPSHOT_PATCH))
      .mockReturnValueOnce(pending.promise);
    const { choose, find, get, panel } = mountPanel({ loader });
    await waitFor(() => void get(".session-diff__file"));
    await choose(".session-diff__section-title", "scope:uncommitted");
    await waitFor(() => {
      expect(find(SKELETON)).not.toBeNull();
      expect(find(".session-diff__file")).toBeNull();
    });
    expect(loader).toHaveBeenLastCalledWith({ scope: "uncommitted" });
    pending.resolve(fileResult(FRESH_PATCH));
    await waitFor(() => expect(panel.textContent).toContain("fresh snapshot line"));
  });

  it("asks again while the gateway computes, and keeps the last changes meanwhile", async () => {
    vi.useFakeTimers();
    const computing = { ...result("feature/test"), computing: true };
    const slow = Promise.withResolvers<SessionsDiffResult>();
    const setVisible = setVisibility(
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible"),
    );
    const loader = vi
      .fn<Loader>()
      .mockResolvedValueOnce(computing)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(computing)
      .mockResolvedValueOnce(fileResult(FRESH_PATCH));
    const onResult = vi.fn();
    const { click, find, get, panel, update } = mountPanel({ loader, onResult });
    await advance(0);
    expect(find(SKELETON)).not.toBeNull();
    expect(onResult).not.toHaveBeenCalled();
    await advance(499);
    expect(loader).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(loader).toHaveBeenCalledTimes(2);
    setVisible("hidden");
    setVisible("visible");
    update({ active: false });
    await advance(0);
    update({ active: true });
    await advance(2_000);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(find(SKELETON)).not.toBeNull();
    expect(onResult).not.toHaveBeenCalled();
    slow.resolve(fileResult(SNAPSHOT_PATCH));
    await advance(0);
    expect(panel.textContent).toContain("snapshot line");
    expect(onResult).toHaveBeenCalledTimes(1);

    click(".session-diff__refresh");
    await advance(0);
    expect(panel.textContent).toContain("snapshot line");
    expect(get(".session-diff").getAttribute("aria-busy")).toBe("true");
    expect(onResult).toHaveBeenCalledTimes(1);
    await advance(500);
    expect(panel.textContent).toContain("fresh snapshot line");
    expect(get(".session-diff").getAttribute("aria-busy")).toBe("false");
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it("does not ask while nobody looks, and stops with its session or its end", async () => {
    vi.useFakeTimers();
    const setVisible = setVisibility(
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible"),
    );
    const loader = vi
      .fn<Loader>()
      .mockResolvedValue({ ...result("feature/test"), computing: true });
    const { panel, unmount, update } = mountPanel({ loader });
    await advance(0);
    update({ active: false });
    await advance(1_000);
    expect(loader).toHaveBeenCalledTimes(1);
    update({ active: true });
    await advance(500);
    expect(loader).toHaveBeenCalledTimes(2);
    setVisible("hidden");
    await advance(1_000);
    expect(loader).toHaveBeenCalledTimes(2);
    setVisible("visible");
    await advance(0);
    expect(loader).toHaveBeenCalledTimes(3);
    update({ owner: owner("replacement"), loader: async () => result("replacement") });
    await advance(1_000);
    expect(panel.textContent).toContain("replacement");
    expect(loader).toHaveBeenCalledTimes(3);
    update({ loader });
    await advance(0);
    unmount();
    await advance(1_000);
    expect(loader).toHaveBeenCalledTimes(4);
  });

  it("reads again after a failure and keeps the focus in the panel", async () => {
    const pending = Promise.withResolvers<SessionsDiffResult>();
    const loader = vi
      .fn<Loader>()
      .mockRejectedValueOnce(new Error("Diff unavailable"))
      .mockReturnValueOnce(pending.promise);
    const { find, get, panel } = mountPanel({ mobile: true, loader });
    await waitFor(() => expect(find(ERROR)).not.toBeNull());
    const retry = get(`${ERROR} button`);
    expect(retry.textContent?.trim()).toBe("Retry");
    retry.focus();
    retry.click();
    await waitFor(() => {
      expect(loader).toHaveBeenCalledTimes(2);
      expect(find(ERROR)).toBeNull();
      expect(find(SKELETON)).not.toBeNull();
      expect(get(".session-diff__refresh").hasAttribute("disabled")).toBe(true);
    });
    expect(loader).toHaveBeenLastCalledWith({ scope: "all" }, { refresh: true });
    expect(document.activeElement).toBe(panel);
    pending.resolve(fileResult(SNAPSHOT_PATCH));
    await waitFor(() => expect(panel.textContent).toContain("snapshot line"));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("says that a read failed when the answer has no files", async () => {
    // SAFETY: a gateway of another version can answer anything.
    const loader = vi.fn<Loader>().mockResolvedValue({} as SessionsDiffResult);
    const { find, get } = mountPanel({ loader });
    await waitFor(() => expect(find(ERROR)).not.toBeNull());
    expect(find(SKELETON)).toBeNull();
    expect(get(".session-diff").getAttribute("aria-busy")).toBe("false");
  });

  it("follows the scope that its owner asks for, and no other owner's", async () => {
    const mine = owner("mine");
    const loader = vi.fn<Loader>(async () => fileResult(SNAPSHOT_PATCH));
    const { update } = mountPanel({
      owner: mine,
      scopeRequest: { owner: mine, scope: { scope: "uncommitted" } },
      loader,
    });
    await waitFor(() => expect(loader).toHaveBeenLastCalledWith({ scope: "uncommitted" }));
    update({ scopeRequest: { owner: owner("other"), scope: { scope: "commit", commit: "abc" } } });
    await Promise.resolve();
    flush();
    expect(loader).toHaveBeenCalledTimes(1);
    update({ scopeRequest: { owner: mine, scope: { scope: "commit", commit: "abc" } } });
    await waitFor(() =>
      expect(loader).toHaveBeenLastCalledWith({ scope: "commit", commit: "abc" }),
    );
  });
});
