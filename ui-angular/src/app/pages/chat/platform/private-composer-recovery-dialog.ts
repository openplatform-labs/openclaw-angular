import { signal, untracked } from "@angular/core";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";

/**
 * Substitute for ui/src/pages/chat/components/private-composer-recovery-dialog.tsx. The engine
 * asks for a review; the Angular dialog attaches itself as the view and answers it.
 */
export type PrivateComposerDraft = {
  text: string;
  attachments: readonly ChatAttachment[];
  hasGoal: boolean;
  pendingReads: number;
  isCurrent: () => boolean;
  signal: AbortSignal;
  labels?: { title: string; description: string; text: string; discard: string };
};

export type PrivateDraftReview = {
  readonly draft: PrivateComposerDraft;
  /** False keeps the draft. True discards it, unless the draft changed in the meantime. */
  readonly finish: (discard: boolean) => void;
};

export type PrivateDraftReviewView = { preload?: () => Promise<unknown> };

const reviews = signal<readonly PrivateDraftReview[]>([]);
let attachedView: PrivateDraftReviewView | undefined;

/** Open reviews, oldest first. */
export const privateDraftReviews = reviews.asReadonly();

/** Registers the dialog. Detaching it answers every open review with "keep the draft". */
export function attachPrivateDraftReviewView(view: PrivateDraftReviewView): () => void {
  attachedView = view;
  return () => {
    if (attachedView !== view) {
      return;
    }
    attachedView = undefined;
    for (const review of untracked(reviews)) {
      review.finish(false);
    }
  };
}

/** Rejects without a view, so callers report the review as unavailable and keep the draft. */
export async function preloadPrivateComposerRecovery(): Promise<void> {
  await attachedView?.preload?.();
  if (!attachedView) {
    throw new Error("The private draft review dialog is not available.");
  }
}

export function reviewPrivateComposerDraft(params: PrivateComposerDraft): Promise<boolean> {
  if (params.signal.aborted) {
    return Promise.resolve(false);
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const release = () => {
      settled = true;
      params.signal.removeEventListener("abort", abort);
      reviews.update((open) => open.filter((entry) => entry !== review));
    };
    const finish = (discard: boolean) => {
      if (!settled) {
        const accepted = discard && !params.signal.aborted && params.isCurrent();
        release();
        resolve(accepted);
      }
    };
    const abort = () => finish(false);
    const review: PrivateDraftReview = { draft: params, finish };
    params.signal.addEventListener("abort", abort, { once: true });
    preloadPrivateComposerRecovery().then(
      () => {
        if (settled) {
          return;
        }
        if (params.isCurrent()) {
          reviews.update((open) => [...open, review]);
        } else {
          finish(false);
        }
      },
      (error: unknown) => {
        if (!settled) {
          release();
          reject(error);
        }
      },
    );
  });
}
