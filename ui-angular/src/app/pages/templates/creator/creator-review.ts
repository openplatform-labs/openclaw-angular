import { computed, linkedSignal, type Signal } from "@angular/core";
import type { TemplatesDraftsReviewResult } from "@openclaw/gateway-protocol";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { TemplateCreator } from "@ui/pages/templates/creator-publication.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { createTemplateSignIn, type TemplateSignInCard } from "./creator-sign-in";
import type { TemplatePackagePreviewReader } from "./template-item-details";

registerEnglishCatalog(registerTemplateCreatorEnglish);

export type TemplatePublishStatus =
  | "publishing"
  | "checkingStatus"
  | "unconfirmed"
  | "notPublished"
  | "pending"
  | "published"
  | "draftUnavailable"
  | "updating"
  | "unpublished";

export type TemplatePublishAction =
  /** Preview and Publish of the current review. */
  | {
      readonly kind: "publish";
      openPreview(this: void): void;
      publish(this: void): void;
    }
  | { readonly kind: "busy"; readonly label: string }
  | { readonly kind: "submission"; readonly href: string }
  | { readonly kind: "copy-link"; readonly url: string }
  | { readonly kind: "check"; run(this: void): void }
  | { readonly kind: "retry"; readonly label: string; run(this: void): void };

export type TemplatePublishCard = {
  readonly status: TemplatePublishStatus;
  readonly statusLabel: string;
  readonly name: string;
  readonly byline: string | null;
  readonly description: string;
  readonly iconUrl: string | undefined;
  readonly hint: string | null;
  /** Says that files were left out of the copy. */
  readonly skippedFiles: string | null;
  readonly error: string | null;
  readonly action: TemplatePublishAction | null;
};

export type TemplatePublishPreview = {
  readonly review: TemplatesDraftsReviewResult;
  readonly byline: string;
  readonly statusLabel: string;
  readonly readPackagePreview: TemplatePackagePreviewReader;
  publish(this: void): void;
  close(this: void): void;
};

export type TemplateCreatorReview = {
  /** Set while ClawHub needs a sign-in. It replaces the card. */
  readonly signIn: Signal<TemplateSignInCard | null>;
  readonly card: Signal<TemplatePublishCard | null>;
  /** The draft could not be reviewed even once. Shown instead of the card. */
  readonly failure: Signal<{
    readonly title: string;
    readonly message: string;
    readonly retryLabel: string;
    retry(this: void): void;
  } | null>;
  /** The open preview dialog. It closes when the review is replaced or stops being current. */
  readonly preview: Signal<TemplatePublishPreview | null>;
};

export function templatePublishStatus(
  state: Pick<
    TemplateCreator,
    "busy" | "error" | "publication" | "publicationIssue" | "reviewCurrent"
  >,
): TemplatePublishStatus {
  if (state.busy === "publishing") {
    return "publishing";
  }
  if (state.publicationIssue) {
    if (state.busy === "reviewing") {
      return "checkingStatus";
    }
    return state.publicationIssue === "unconfirmed" ? "unconfirmed" : "notPublished";
  }
  if (state.publication) {
    return state.publication.publicationStatus;
  }
  if (state.busy || !state.reviewCurrent) {
    return !state.busy && state.error ? "draftUnavailable" : "updating";
  }
  return "unpublished";
}

const HINT_KEYS: Partial<Record<TemplatePublishStatus, string>> = {
  updating: "templatesDraft.updatingHint",
  draftUnavailable: "templatesDraft.draftUnavailableHint",
  unconfirmed: "templatesDraft.unconfirmedHint",
  checkingStatus: "templatesDraft.checkingHint",
  notPublished: "templatesDraft.notPublishedHint",
};

const BUSY_KEYS: Partial<Record<TemplatePublishStatus, string>> = {
  publishing: "templatesDraft.publishing",
  updating: "templatesDraft.preparing",
  checkingStatus: "templatesDraft.checking",
};

const byline = (publisher: string) => t("templatesDraft.byCreator", { creator: `@${publisher}` });

/** Review, sign-in and publication of one template draft. Needs an injection context. */
export function createTemplateCreatorReview(flow: () => TemplateCreator): TemplateCreatorReview {
  const live = subscribableSignal(flow, (owner) => owner);
  // The owner changes in place, so every publication must reach the readers.
  const state = computed(() => live() ?? flow(), { equal: () => false });
  const signInCard = createTemplateSignIn({ state: () => state().signIn, flow });
  const status = computed(() => templatePublishStatus(state()));
  const readyReview = computed(() => (status() === "unpublished" ? state().review : null));
  const previewOpen = linkedSignal<TemplatesDraftsReviewResult | null, boolean>({
    source: readyReview,
    computation: () => false,
  });

  /** Publishes what the reader saw, and nothing newer. */
  const publish = (draft: TemplatesDraftsReviewResult) => {
    previewOpen.set(false);
    const owner = flow();
    if (owner.review?.reviewToken === draft.reviewToken) {
      void owner.publish();
    }
  };

  function action(): TemplatePublishAction | null {
    const current = status();
    const draft = readyReview();
    if (draft) {
      return {
        kind: "publish",
        openPreview: () => {
          if (readyReview() === draft) {
            previewOpen.set(true);
          }
        },
        publish: () => publish(draft),
      };
    }
    const busyKey = BUSY_KEYS[current];
    if (busyKey) {
      return { kind: "busy", label: t(busyKey) };
    }
    const url = state().publication?.url;
    if (current === "pending" && url) {
      return { kind: "submission", href: `${url}?view=submission` };
    }
    if (current === "published" && url) {
      return { kind: "copy-link", url };
    }
    if (current === "unconfirmed") {
      return { kind: "check", run: () => void flow().checkPublication() };
    }
    return current === "notPublished" || current === "draftUnavailable"
      ? {
          kind: "retry",
          label: t(current === "draftUnavailable" ? "templatesDraft.tryAgain" : "common.retry"),
          run: () => flow().retryReview(),
        }
      : null;
  }

  return {
    signIn: computed(() => (state().signIn ? signInCard : null)),
    card: computed(() => {
      const { review, error, signIn } = state();
      if (!review || signIn) {
        return null;
      }
      const current = status();
      const hintKey =
        current === "pending" && error ? "templatesDraft.statusDelayed" : HINT_KEYS[current];
      return {
        status: current,
        statusLabel: t(`templatesDraft.${current}`),
        name: review.displayName,
        byline: review.publisher ? byline(review.publisher) : null,
        description: review.description,
        iconUrl: review.iconUrl,
        hint: hintKey ? t(hintKey) : null,
        skippedFiles: review.skippedBinaryFiles ? t("templatesDraft.binaryFilesSkipped") : null,
        error: current !== "pending" && !BUSY_KEYS[current] ? error : null,
        action: action(),
      };
    }),
    failure: computed(() => {
      const { review, busy, error, signIn } = state();
      return !review && !busy && error && !signIn
        ? {
            title: t("templatesDraft.draftUnavailable"),
            message: error,
            retryLabel: t("templatesDraft.tryAgain"),
            retry: () => flow().retryReview(),
          }
        : null;
    }),
    preview: computed(() => {
      const draft = previewOpen() && !state().signIn ? readyReview() : null;
      return draft
        ? {
            review: draft,
            byline: byline(draft.publisher),
            statusLabel: t("templatesDraft.unpublished"),
            readPackagePreview: (item) => flow().readPackagePreview(item),
            publish: () => publish(draft),
            close: () => previewOpen.set(false),
          }
        : null;
    }),
  };
}
