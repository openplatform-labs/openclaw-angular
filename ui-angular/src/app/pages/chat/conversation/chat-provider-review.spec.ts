import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import type { ProviderReview, ProviderReviewView } from "../session-features";
import { ChatProviderReviewDialog, ChatProviderReviewNotice } from "./chat-provider-review";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => (dom = installDialogDom()));
afterEach(() => dom.restore());

const REVIEW = {
  id: "review-1",
  explanation: "The request asks for an exploit.\n<b>Two</b> findings.",
  continuationMessage: "Continue with the defensive part only.",
} as NonNullable<ProviderReviewView["review"]>;

const paused: ProviderReviewView = {
  review: REVIEW,
  title: "Session paused for review",
  body: "Read the findings before you continue.",
  hasFindings: true,
  canContinue: true,
  available: true,
  canWrite: true,
  open: false,
  pending: false,
  refreshing: false,
  submitted: false,
  error: null,
};

async function showReview(initial: Partial<ProviderReviewView> = {}) {
  const view = signal<ProviderReviewView>({ ...paused, ...initial });
  const owner = {
    view,
    open: vi.fn(() => view.update((current) => ({ ...current, open: true }))),
    close: vi.fn(() => view.update((current) => ({ ...current, open: false }))),
    acknowledge: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
    reset: vi.fn(async () => undefined),
  } satisfies ProviderReview;
  const fixtures = [ChatProviderReviewNotice, ChatProviderReviewDialog].map((component) => {
    const fixture = TestBed.createComponent<{}>(component);
    fixture.componentRef.setInput("owner", owner);
    return fixture;
  });
  // Only now: every new fixture takes the element of the one before out of the document.
  document.body.append(...fixtures.map(({ nativeElement }): HTMLElement => nativeElement));
  const settle = async () => {
    for (const fixture of fixtures) {
      await fixture.whenStable();
    }
    await dom.completeFrames();
  };
  await settle();
  const [notice, dialog] = fixtures.map((fixture): HTMLElement => fixture.nativeElement);
  return {
    owner,
    notice: notice!,
    dialog: dialog!,
    show: async (next: Partial<ProviderReviewView>) => {
      view.set({ ...paused, ...next });
      await settle();
    },
    settle,
    button: (name: string) =>
      [...document.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === name,
      ),
  };
}

it("says why the session stopped, and opens the findings", async () => {
  const { button, dialog, notice, owner, settle } = await showReview();
  expect(notice.getAttribute("role")).toBe("alert");
  expect(notice.querySelector("strong")?.textContent).toBe(paused.title);
  expect(notice.textContent).toContain(paused.body);
  expect(dialog.querySelector("dialog")).toBeNull();
  button("Review findings")?.click();
  await settle();
  expect(owner.open).toHaveBeenCalledOnce();
  expect(dialog.querySelector("dialog")?.open).toBe(true);
  expect(dialog.textContent).toContain(REVIEW.explanation);
  expect(dialog.querySelector("b")).toBeNull();
  expect(dialog.querySelector("blockquote")?.textContent).toBe(REVIEW.continuationMessage);
});

it("focuses Close, so that nobody continues before reading", async () => {
  const { button, dialog, owner, settle } = await showReview({ open: true });
  expect(document.activeElement?.closest("button")).toBe(button("Close"));
  button("Close")?.click();
  await settle();
  expect(owner.close).toHaveBeenCalledOnce();
  expect(dialog.querySelector("dialog")).toBeNull();
  expect(owner.acknowledge).not.toHaveBeenCalled();
});

it("continues or starts over, unless the user may not write or one of them runs", async () => {
  const { button, owner, show } = await showReview({ open: true });
  const names = () =>
    [...document.querySelectorAll<HTMLButtonElement>("openclaw-modal-actions button")].map(
      (action) => `${action.textContent?.trim()}${action.disabled ? " (off)" : ""}`,
    );
  const [, reset, acknowledge] = names();
  button(reset!)?.click();
  button(acknowledge!)?.click();
  expect(owner.reset).toHaveBeenCalledOnce();
  expect(owner.acknowledge).toHaveBeenCalledOnce();
  await show({ open: true, canWrite: false });
  expect(names()).toEqual(["Close", `${reset} (off)`, `${acknowledge} (off)`]);
  await show({ open: true, pending: true });
  expect(names()[1]).toBe(`${reset} (off)`);
  expect(names()[2]).toMatch(/ \(off\)$/u);
});

it("asks what became of an accepted continuation", async () => {
  const { dialog, owner, show } = await showReview({ open: true, submitted: true });
  const actions = () => [
    ...document.querySelectorAll<HTMLButtonElement>("openclaw-modal-actions button"),
  ];
  expect(dialog.querySelector('[role="status"]')?.textContent?.trim()).toBeTruthy();
  expect(actions().at(-1)?.disabled).toBe(true);
  actions()[1]?.click();
  expect(owner.refresh).toHaveBeenCalledOnce();
  await show({ open: true, submitted: true, error: "The gateway did not answer" });
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(
    "The gateway did not answer",
  );
});

it("shows an error in the notice only while the findings are closed", async () => {
  const error = "Couldn’t continue";
  const { notice, show } = await showReview({ error });
  expect(notice.textContent).toContain(error);
  await show({ error, open: true });
  expect(notice.textContent).not.toContain(error);
  await show({ error, refreshing: true });
  expect(notice.textContent).not.toContain(error);
});

it("offers no continuation when the provider stopped the session", async () => {
  const { button, dialog, notice, show } = await showReview({ hasFindings: false });
  expect(notice.querySelector("button")).toBeNull();
  await show({ open: true, canContinue: false });
  expect(dialog.querySelector("blockquote")).toBeNull();
  expect(document.querySelectorAll("openclaw-modal-actions button")).toHaveLength(2);
  expect(button("Close")).toBeDefined();
});
