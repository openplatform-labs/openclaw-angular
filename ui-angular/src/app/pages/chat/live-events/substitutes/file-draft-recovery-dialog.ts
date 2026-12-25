import { signal, untracked, type Signal } from "@angular/core";
import { t } from "@ui/i18n/index.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { downloadTextFile } from "@ui/lib/download.ts";
import type { FileSidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";

/**
 * Substitute for ui/src/pages/chat/components/file-draft-recovery-dialog-loading.tsx. Callers ask
 * for a review; the Angular dialog attaches itself as the view, brings the texts and drives the
 * review.
 */
export type FileDraft = {
  name: string;
  path: string;
  context: FileSidebarContent["draftContext"];
  content: string;
  isCurrent: () => boolean;
  discard: () => boolean;
};

export type FileDraftReview = {
  /** Drafts still kept, in the order they were given. */
  readonly remaining: Signal<readonly FileDraft[]>;
  /** Ready to show, or empty. */
  readonly error: Signal<string>;
  /** The draft copied last. */
  readonly copied: Signal<FileDraft | undefined>;
  copy(draft: FileDraft): Promise<void>;
  download(draft: FileDraft): void;
  /** Discarding the last draft finishes the review. */
  discard(draft: FileDraft): void;
  /** Closes the dialog and keeps the remaining drafts. */
  finish(): void;
};

export type FileDraftReviewView = { preload?: () => Promise<unknown> };

const reviews = signal<readonly FileDraftReview[]>([]);
let attachedView: FileDraftReviewView | undefined;

/** Open reviews, oldest first. */
export const fileDraftReviews = reviews.asReadonly();

/** Registers the dialog. Detaching it finishes every open review; the drafts are kept. */
export function attachFileDraftReviewView(view: FileDraftReviewView): () => void {
  attachedView = view;
  return () => {
    if (attachedView !== view) {
      return;
    }
    attachedView = undefined;
    for (const review of untracked(reviews)) {
      review.finish();
    }
  };
}

/** Rejects without a view. The caller reports that, and the drafts stay kept. */
export async function reviewFileDrafts(drafts: readonly FileDraft[]): Promise<void> {
  await attachedView?.preload?.();
  if (!attachedView) {
    throw new Error("The file draft review dialog is not available.");
  }
  const current = drafts.filter((draft) => draft.isCurrent());
  if (current.length === 0) {
    return;
  }
  await new Promise<void>((resolve) => {
    const review = createReview(current, () => {
      reviews.update((open) => open.filter((entry) => entry !== review));
      resolve();
    });
    reviews.update((open) => [...open, review]);
  });
}

function createReview(drafts: readonly FileDraft[], settle: () => void): FileDraftReview {
  let settled = false;
  const remaining = signal(drafts);
  const error = signal("");
  const copied = signal<FileDraft | undefined>(undefined);

  const isCurrent = (draft: FileDraft): boolean => {
    if (settled) {
      return false;
    }
    if (!untracked(remaining).includes(draft) || !draft.isCurrent()) {
      error.set(t("chat.detailPanel.draftRecovery.changed"));
      return false;
    }
    return true;
  };
  const finish = () => {
    if (!settled) {
      settled = true;
      settle();
    }
  };

  return {
    remaining: remaining.asReadonly(),
    error: error.asReadonly(),
    copied: copied.asReadonly(),
    async copy(draft) {
      if (!isCurrent(draft)) {
        return;
      }
      const done = await copyToClipboard(draft.content, () => isCurrent(draft));
      if (isCurrent(draft)) {
        copied.set(done ? draft : undefined);
        error.set(done ? "" : t("chat.detailPanel.draftRecovery.copyFailed"));
      }
    },
    download(draft) {
      if (isCurrent(draft)) {
        downloadTextFile(draft.name, draft.content);
      }
    },
    discard(draft) {
      if (!isCurrent(draft) || !draft.discard()) {
        return;
      }
      remaining.update((kept) => kept.filter((entry) => entry !== draft));
      error.set("");
      if (untracked(remaining).length === 0) {
        finish();
      }
    },
    finish,
  };
}
