import { afterEach, expect, it, vi } from "vitest";
import {
  attachFileDraftReviewView,
  fileDraftReviews,
  reviewFileDrafts,
  type FileDraft,
} from "./file-draft-recovery-dialog";

const detach: (() => void)[] = [];
afterEach(() => {
  for (const stop of detach.splice(0)) {
    stop();
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const attach = (view = {}) => {
  const stop = attachFileDraftReviewView(view);
  detach.push(stop);
  return stop;
};

const draft = (name: string, patch: Partial<FileDraft> = {}): FileDraft => ({
  name,
  path: `/${name}`,
  context: undefined,
  content: `content of ${name}`,
  isCurrent: () => true,
  discard: vi.fn(() => true),
  ...patch,
});

async function open(...drafts: FileDraft[]) {
  const closed = vi.fn();
  const done = reviewFileDrafts(drafts).then(closed);
  await vi.waitFor(() => expect(fileDraftReviews()).toHaveLength(1));
  return { review: fileDraftReviews()[0]!, closed, done };
}

it("fails visibly, and keeps the drafts, when no dialog is attached", async () => {
  const kept = draft("a.ts");
  await expect(reviewFileDrafts([kept])).rejects.toThrow("not available");
  expect(kept.discard).not.toHaveBeenCalled();
  expect(fileDraftReviews()).toEqual([]);
});

it("does not open for drafts that are gone", async () => {
  attach();
  await reviewFileDrafts([draft("a.ts", { isCurrent: () => false })]);
  expect(fileDraftReviews()).toEqual([]);
});

it("finishes once the last draft is discarded", async () => {
  attach();
  const [first, second] = [draft("a.ts"), draft("b.ts")];
  const { review, closed, done } = await open(first, second);
  review.discard(first);
  expect(review.remaining()).toEqual([second]);
  expect(closed).not.toHaveBeenCalled();
  review.discard(second);
  await done;
  expect(first.discard).toHaveBeenCalledOnce();
  expect(fileDraftReviews()).toEqual([]);
});

it("keeps a draft whose file refuses to discard it", async () => {
  attach();
  const kept = draft("a.ts", { discard: () => false });
  const { review } = await open(kept);
  review.discard(kept);
  expect(review.remaining()).toEqual([kept]);
});

it("does nothing with a draft that changed meanwhile, and says so", async () => {
  attach();
  let current = true;
  const changed = draft("a.ts", { isCurrent: () => current });
  const { review } = await open(changed);
  current = false;
  review.discard(changed);
  expect(changed.discard).not.toHaveBeenCalled();
  expect(review.error()).not.toBe("");
});

it("reports whether a draft was copied", async () => {
  attach();
  const writeText = vi.fn(async (_text: string) => undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const file = draft("a.ts");
  const { review } = await open(file);
  await review.copy(file);
  expect(writeText).toHaveBeenCalledWith("content of a.ts");
  expect(review.copied()).toBe(file);
  expect(review.error()).toBe("");
});

it("closes open reviews without discarding when the dialog goes away", async () => {
  const stop = attach();
  const kept = draft("a.ts");
  const { done } = await open(kept);
  stop();
  await done;
  expect(kept.discard).not.toHaveBeenCalled();
  expect(fileDraftReviews()).toEqual([]);
});
