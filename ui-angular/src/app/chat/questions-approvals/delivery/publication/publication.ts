import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import {
  resolvePublicationAccount,
  resolvePublicationAccounts,
  resolvePublicationAction,
  resolvePublicationDetails,
  showsMobileRefresh,
  type PublicationAccounts,
  type PublicationAction,
  type PublicationActionKind,
  type PublicationDetails,
  type PublicationIdentity,
  type PublicationSource,
} from "./publication-view";

export interface PublicationControlsView {
  readonly action: PublicationAction | null;
  readonly accounts: PublicationAccounts | null;
  readonly account: PublicationIdentity | undefined;
  readonly details: PublicationDetails | null;
  /** The button in the heading of the phone view. */
  readonly refresh: { readonly label: string; readonly disabled: boolean } | undefined;
  /** An action failed in an unexpected way. It takes the place of the actions. */
  readonly failure: { readonly message: string; readonly retryLabel: string } | undefined;
}

export interface PublicationControls {
  /** Null without a publication. */
  readonly view: Signal<PublicationControlsView | null>;
  run(action: PublicationActionKind): void;
  select(source: PublicationSource): void;
  /** Shows the actions again after `failure`. It does not repeat the action. */
  recover(): void;
}

type Attempt = {
  /** The lifetime of the publication that the action belongs to. */
  readonly retired: Promise<void>;
  readonly failure: string | undefined;
};

/**
 * The buttons for one publication: publish, confirm, check, start again, and the choice of the
 * account. `SessionPublication` owns the publication, also through a reconnect; an action that is
 * under way when its owner changes is forgotten here. Port of the operations in
 * ui/src/pages/chat/components/chat-github-publication.tsx.
 */
export function createPublicationControls(options: {
  publication: () => GitHubPublicationView | undefined;
  presented?: () => boolean;
  mobile?: boolean | (() => boolean);
  publishLabel?: () => string | undefined;
  pendingLabel?: () => string | undefined;
}): PublicationControls {
  const mobile = () =>
    typeof options.mobile === "function" ? options.mobile() : (options.mobile ?? false);
  const publication = computed(options.publication);
  const attempt = signal<Attempt | null>(null);
  const live = computed(() => {
    const own = attempt();
    return own?.retired === publication()?.readiness.retired ? own : null;
  });
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
  });

  const view = computed((): PublicationControlsView | null => {
    const current = publication();
    if (!current) {
      return null;
    }
    const own = live();
    const busy = own !== null && own.failure === undefined;
    return {
      action: resolvePublicationAction(current, {
        busy,
        publishLabel: options.publishLabel?.(),
        pendingLabel: options.pendingLabel?.(),
      }),
      accounts: resolvePublicationAccounts(current, mobile()),
      account: resolvePublicationAccount(current),
      details: resolvePublicationDetails(current, mobile()),
      refresh:
        mobile() && showsMobileRefresh(current)
          ? { label: t("githubPublication.refresh"), disabled: busy }
          : undefined,
      failure:
        own?.failure === undefined
          ? undefined
          : { message: own.failure, retryLabel: t("common.retry") },
    };
  });
  /** What the user can press now. A click can arrive after the state changed. */
  const callback = (kind: PublicationActionKind) => {
    const current = publication();
    const own = live();
    if (!current || (own && own.failure === undefined) || current.activity !== null) {
      return undefined;
    }
    const action = view()?.action;
    if (action?.kind === "button" && action.action === kind && action.disabled) {
      return undefined;
    }
    switch (kind) {
      case "publish":
        return current.onPublish;
      case "confirm":
        return current.onConfirm;
      case "refresh":
        return current.onRefresh;
      case "new":
        return current.onNewAction;
    }
  };

  return {
    view,
    run(kind) {
      untracked(() => {
        const retired = publication()?.readiness.retired;
        const completion = callback(kind)?.();
        if (!completion || !retired) {
          return;
        }
        const own: Attempt = { retired, failure: undefined };
        attempt.set(own);
        const settle = (next: Attempt | null) => {
          if (!destroyed && untracked(attempt) === own) {
            attempt.set(next);
          }
        };
        void Promise.race([completion, retired]).then(
          () => settle(null),
          (error: unknown) => settle({ retired, failure: formatUiError(error) }),
        );
      });
    },
    select(source) {
      untracked(() => {
        const current = publication();
        const accounts = current && resolvePublicationAccounts(current, mobile());
        if (accounts && !accounts.disabled && (options.presented?.() ?? true)) {
          current.onSelect?.(source);
        }
      });
    },
    recover: () => attempt.set(null),
  };
}
