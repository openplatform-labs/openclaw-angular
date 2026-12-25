import { TestBed } from "@angular/core/testing";
import { createOverlay } from "@ui/components/overlay-lifecycle.ts";
import {
  forgetInstantThreadPage,
  retainInstantThreadRestore,
  takeInstantThreadRestore,
} from "@ui/pages/new-session/instant-thread-restore.ts";
import { createNewSessionRouteData as routeData } from "@ui/pages/new-session/location.test-support.ts";
import { ComposerDictationOwner } from "@ui/pages/chat/composer-dictation.ts";
import { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createDraftPageContext,
  mountDraftPage,
  openDraftPage,
} from "./testing/draft-page-harness";

afterEach(() => vi.restoreAllMocks());

const open = async (data?: Parameters<typeof mountDraftPage>[1]) => {
  const { context, request } = await createDraftPageContext();
  const page = mountDraftPage(context, data);
  await page.settle();
  return { ...page, context, request };
};

describe("new session draft page", () => {
  it.each(["pointerdown", "keydown"] as const)(
    "preloads submission on first composer %s after model configuration intent",
    async (firstIntent) => {
      const { element, preload, textarea } = await open();
      const dispatch = (target: Element, type: "pointerdown" | "keydown") =>
        target.dispatchEvent(
          type === "keydown"
            ? new KeyboardEvent(type, { key: "ArrowDown", bubbles: true })
            : new Event(type, { bubbles: true }),
        );
      const model = element.querySelector(".chat-composer-model-control")!;
      dispatch(model, "pointerdown");
      dispatch(model, "keydown");
      expect(preload).not.toHaveBeenCalled();
      dispatch(textarea(), firstIntent);
      expect(preload).toHaveBeenCalledOnce();
      dispatch(textarea(), "pointerdown");
      dispatch(textarea(), "keydown");
      expect(preload).toHaveBeenCalledOnce();
    },
  );

  it("stops listening when the page is left", async () => {
    const page = await open();
    const owner = page.owner();
    const flush = vi.spyOn(owner.submission.draftPersistence, "persistNow");
    page.destroy();
    flush.mockClear();
    page.element.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new Event("beforeunload"));
    expect(page.preload).not.toHaveBeenCalled();
    expect(flush).not.toHaveBeenCalled();
    expect(owner.isConnected).toBe(false);
    expect(owner.presentSubmit).toBeUndefined();
    expect(owner.titlePreparation).toBeUndefined();
    expect(owner.submission.composerTextarea.getTextarea()).toBeNull();
  });

  it("saves the draft when the document goes away", async () => {
    const page = await open();
    const flush = vi.spyOn(page.owner().submission.draftPersistence, "persistNow");
    window.dispatchEvent(new Event("beforeunload"));
    expect(flush).toHaveBeenCalledOnce();
  });

  it("prepares composer options once per typed text without replacing the input", async () => {
    const page = await open();
    const input = page.textarea();
    await page.type("warmup");
    const prepare = vi.spyOn(NewSessionPageOwner.prototype, "composerOptions");
    for (const text of ["h", "he", "hello"]) {
      await page.type(text);
      expect(page.textarea()).toBe(input);
      expect(input.value).toBe(text);
      expect(page.owner().submission.message).toBe(text);
    }
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it("focuses an opened draft and refocuses without changing its message", async () => {
    const page = await open();
    expect(document.activeElement).toBe(page.textarea());
    await page.type("Keep this draft; do not submit it");
    const other = page.element.querySelector<HTMLButtonElement>(".other")!;
    other.focus();
    page.page.focusComposer();
    await page.settle();
    expect(document.activeElement).toBe(page.textarea());
    expect(page.textarea().value).toBe("Keep this draft; do not submit it");
    page.page.focusComposer();
    other.focus();
    await page.settle();
    expect(document.activeElement).toBe(other);
    (document.openClawModalLayers ??= new Set()).add(other);
    onTestFinished(() => void document.openClawModalLayers?.delete(other));
    page.page.focusComposer();
    await page.settle();
    expect(document.activeElement).toBe(other);
  });

  it("sends typing outside the fields to the composer, and leaves open menus their keys", async () => {
    const page = await open();
    const button = page.element.querySelector<HTMLButtonElement>(".other")!;
    const press = (key: string) => {
      button.focus();
      button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      return document.activeElement;
    };
    expect(press("x")).toBe(page.textarea());
    expect(press("Enter")).toBe(button);
    expect(press("ArrowDown")).toBe(button);
    const menu = page.element.appendChild(document.createElement("div"));
    menu.setAttribute("role", "menu");
    menu.popover = "manual";
    // jsdom has no popovers.
    Object.assign(menu, { showPopover: () => undefined, hidePopover: () => undefined });
    const overlay = createOverlay("new-session-routing-test", undefined, {
      dismissOutsideFocus: false,
    });
    onTestFinished(() => overlay.dispose());
    overlay.bindSurface(menu);
    overlay.request(true);
    expect(press(" ")).not.toBe(page.textarea());
    overlay.request(false);
    page.destroy();
    const outside = document.body.appendChild(document.createElement("button"));
    onTestFinished(() => outside.remove());
    outside.focus();
    outside.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }));
    expect(document.activeElement).toBe(outside);
  });

  it("keeps destination input through pending data, settlement, and agent resolution", async () => {
    const page = await open(routeData("research"));
    window.history.replaceState({}, "", "/new?agent=research&catalog=claude");
    page.data.set(undefined);
    await page.settle();
    await page.type("keep this fast draft");
    page.data.set({ ...routeData(""), requestedAgentId: "research", catalogId: "claude" });
    await page.settle();
    expect(page.textarea().value).toBe("keep this fast draft");
    page.data.set({ ...routeData("research"), catalogId: "claude" });
    await page.settle();
    expect(page.textarea().value).toBe("keep this fast draft");
  });

  it("clears a draft when a different route settles without destination-owned input", async () => {
    window.history.replaceState({}, "", "/new?agent=research&catalog=claude");
    const page = await open({ ...routeData("research"), catalogId: "claude" });
    await page.type("route-owned draft");
    window.history.replaceState({}, "", "/new?agent=main&catalog=codex");
    page.data.set(undefined);
    await page.settle();
    expect(page.textarea().value).toBe("");
  });

  it("closes what belongs to the previous address when the data changes", async () => {
    const page = await open();
    const owner = page.owner();
    owner.browser.popoverCallbacks("project").onPopoverShow();
    const lifetime = owner.submissionLifetime;
    page.data.set(routeData("research"));
    await page.settle();
    expect(page.owner()).toBe(owner);
    expect(owner.data?.agentId).toBe("research");
    expect(owner.browser.popoverOpen("project")).toBe(false);
    expect(owner.submissionLifetime).not.toBe(lifetime);
  });

  it("offers the draft again after leaving the page", async () => {
    window.history.replaceState({}, "", "/new?agent=main");
    const page = await open();
    await page.type("Come back to this");
    page.destroy();
    const again = openDraftPage();
    await again.settle();
    expect(again.owner()).not.toBe(page.owner());
    expect(again.textarea().value).toBe("Come back to this");
  });

  it.each(["change route", "remove the text", "disconnect"] as const)(
    "opens pasted text beside the draft and closes it on %s",
    async (transition) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("")),
      );
      const page = await open(routeData("research"));
      await page.type("Review the attachment");
      const original = "# Original pasted content\n".repeat(100);
      const paste = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", {
        value: { items: [], files: [], getData: () => original },
      });
      page.textarea().dispatchEvent(paste);
      expect(paste.defaultPrevented).toBe(true);
      const owner = page.owner();
      const { attachmentDraft } = owner.submission;
      await vi.waitFor(() => expect(attachmentDraft.attachments).toHaveLength(1));
      page.composer.options().onOpenSidebar!({
        kind: "attachment",
        title: "Pasted text",
        sourceIdentity: attachmentDraft.attachments[0]!.id,
      });
      await page.settle();
      expect(page.page.owner().attachmentPanel).toMatchObject({ agentId: "research" });
      if (transition === "change route") {
        window.history.replaceState({}, "", "/new?agent=main");
        page.data.set(routeData("main"));
        await page.settle();
      } else if (transition === "remove the text") {
        attachmentDraft.replace([]);
        await page.settle();
      } else {
        page.destroy();
      }
      expect(owner.attachmentPanel).toBeNull();
    },
  );

  it("keeps the error of an earlier recording while the next microphone connects", async () => {
    const page = await open(routeData("research"));
    const owner = page.owner();
    const capture = new ComposerDictationOwner({
      client: null,
      connected: false,
      enabled: false,
      realtimeTalkActive: false,
      onCommit: () => undefined,
      onError: () => undefined,
    });
    onTestFinished(() => capture.dispose());
    const connecting = vi.spyOn(capture, "connecting", "get").mockReturnValue(true);
    vi.spyOn(owner.dictation, "dictation", "get").mockReturnValue(capture);
    const publish = () => owner.dictation.dispatchEvent(new Event("change"));
    owner.dictationError = "Prior error";
    publish();
    expect(page.view.composerOptions().dictationError).toBeNull();
    owner.dictationError = "Transcription provider unavailable";
    publish();
    expect(page.view.composerOptions().dictationError).toBe("Transcription provider unavailable");
    connecting.mockReturnValue(false);
    publish();
    connecting.mockReturnValue(true);
    publish();
    expect(page.view.composerOptions().dictationError).toBeNull();
  });

  it("tells the draft about sessions only when something it shows changed", async () => {
    const page = await open();
    const changed = vi.spyOn(page.owner(), "changed");
    const { sessions } = page.context;
    await sessions.refresh({ agentId: "main", force: true });
    await page.settle();
    changed.mockClear();
    await sessions.refresh({ agentId: "main", force: true });
    await page.settle();
    const unchanged = changed.mock.calls.length;
    page.request.mockImplementation((method) =>
      method === "sessions.list"
        ? { sessions: [], count: 0, defaults: { modelProvider: "openai", model: "changed" } }
        : {},
    );
    await sessions.refresh({ agentId: "main", force: true });
    await page.settle();
    expect(unchanged).toBe(0);
    expect(changed).toHaveBeenCalled();
  });
});

describe("a draft that comes back after a failed creation", () => {
  function retain(page: Awaited<ReturnType<typeof open>>) {
    const owner = page.owner();
    const data = owner.data!;
    const clear = retainInstantThreadRestore(page.context, {
      draft: { page: owner.host, data, synchronizeGateway() {}, release() {} },
      owns: () => true,
      canDisplay: () => true,
      search: "?agent=main",
    });
    onTestFinished(clear);
    owner.retainedForHandoff = {};
    const restored = takeInstantThreadRestore(page.context, "?agent=main");
    if (!restored) {
      throw new Error("Expected the retained draft");
    }
    onTestFinished(() => forgetInstantThreadPage(restored, owner.host));
    return { owner, restored };
  }

  it("shows the same draft, and a new one for the next address", async () => {
    window.history.replaceState({}, "", "/new?agent=main");
    const page = await open();
    await page.type("Keep this private unsent draft");
    const { owner, restored } = retain(page);
    page.destroy();
    expect(owner.isConnected).toBe(false);

    page.data.set(restored);
    const again = openDraftPage();
    await again.settle();
    expect(again.owner()).toBe(owner);
    expect(owner.isConnected).toBe(true);
    expect(again.textarea().value).toBe("Keep this private unsent draft");
    expect(owner.submission.composerTextarea.getTextarea()).toBe(again.textarea());

    window.history.replaceState({}, "", "/new?agent=research");
    owner.retainedForHandoff = null;
    page.data.set(routeData("research"));
    await again.settle();
    expect(again.owner()).not.toBe(owner);
    expect(owner.isConnected).toBe(false);
    expect(again.textarea().value).toBe("");
  });

  it("replaces the draft on screen", async () => {
    window.history.replaceState({}, "", "/new?agent=main");
    const page = await open();
    await page.type("First");
    const { owner, restored } = retain(page);
    page.destroy();
    page.data.set(routeData("main"));
    const again = openDraftPage();
    await again.settle();
    const shown = again.owner();
    expect(shown).not.toBe(owner);
    page.data.set(restored);
    await again.settle();
    expect(again.owner()).toBe(owner);
    expect(shown.isConnected).toBe(false);
    expect(again.textarea().value).toBe("First");
  });
});

it("looks busy from the first moment of a submission and shows its failure", async () => {
  const page = await open();
  await page.type("Start this");
  const pending = Promise.withResolvers<void>();
  const submit = vi.spyOn(page.owner().submission, "submit").mockReturnValue(pending.promise);
  page.composer.submit();
  await page.settle();
  expect(submit).toHaveBeenCalledOnce();
  expect(page.page.submitting()).toBe(true);
  pending.reject(new Error("Could not prepare the session"));
  await vi.waitFor(() => {
    TestBed.tick();
    expect(page.page.submitting()).toBe(false);
    expect(page.view.error()).toContain("Could not prepare the session");
  });
});
