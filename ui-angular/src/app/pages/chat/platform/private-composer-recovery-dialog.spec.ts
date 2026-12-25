import { afterEach, expect, it, vi } from "vitest";
import {
  attachPrivateDraftReviewView,
  privateDraftReviews,
  reviewPrivateComposerDraft,
  type PrivateComposerDraft,
  type PrivateDraftReviewView,
} from "./private-composer-recovery-dialog";

let detach: (() => void) | undefined;
afterEach(() => detach?.());

function attach(view: PrivateDraftReviewView = {}) {
  detach = attachPrivateDraftReviewView(view);
}

function draft(overrides: Partial<PrivateComposerDraft> = {}) {
  const controller = new AbortController();
  const params: PrivateComposerDraft = {
    text: "private",
    attachments: [],
    hasGoal: false,
    pendingReads: 0,
    isCurrent: () => true,
    signal: controller.signal,
    ...overrides,
  };
  return { controller, params };
}

const opened = () => vi.waitFor(() => expect(privateDraftReviews()).toHaveLength(1));

it.each([true, false])("returns the person's answer (discard: %s)", async (discard) => {
  attach();
  const { params } = draft();
  const result = reviewPrivateComposerDraft(params);
  await opened();
  expect(privateDraftReviews()[0]?.draft).toBe(params);
  privateDraftReviews()[0]?.finish(discard);
  await expect(result).resolves.toBe(discard);
  expect(privateDraftReviews()).toEqual([]);
});

it("keeps the draft when it changed while the dialog was open", async () => {
  attach();
  let current = true;
  const result = reviewPrivateComposerDraft(draft({ isCurrent: () => current }).params);
  await opened();
  current = false;
  privateDraftReviews()[0]?.finish(true);
  await expect(result).resolves.toBe(false);
});

it("closes with the draft kept on abort, on detach, and before opening a stale draft", async () => {
  attach();
  const aborted = draft();
  const first = reviewPrivateComposerDraft(aborted.params);
  await opened();
  aborted.controller.abort();
  await expect(first).resolves.toBe(false);
  await expect(reviewPrivateComposerDraft(aborted.params)).resolves.toBe(false);
  await expect(reviewPrivateComposerDraft(draft({ isCurrent: () => false }).params)).resolves.toBe(
    false,
  );
  const last = reviewPrivateComposerDraft(draft().params);
  await opened();
  detach?.();
  await expect(last).resolves.toBe(false);
  expect(privateDraftReviews()).toEqual([]);
});

it("rejects instead of discarding when the dialog is missing or cannot load", async () => {
  await expect(reviewPrivateComposerDraft(draft().params)).rejects.toThrow("not available");
  attach({ preload: () => Promise.reject(new Error("chunk failed")) });
  await expect(reviewPrivateComposerDraft(draft().params)).rejects.toThrow("chunk failed");
  expect(privateDraftReviews()).toEqual([]);
});
