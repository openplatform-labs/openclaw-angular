import { computed, DestroyRef, inject, signal, type Signal } from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { reserveExternalWindowForDeferredNavigation } from "@ui/lib/open-external-url.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  TemplateCreator,
  TemplateSignInPresentation,
} from "@ui/pages/templates/creator-publication.ts";

registerEnglishCatalog(registerTemplateCreatorEnglish);

export type TemplateSignInCard = {
  /** The code to enter on ClawHub, otherwise what to do or what went wrong. */
  readonly status: Signal<string>;
  /** `status` is the approval code. */
  readonly showsCode: Signal<boolean>;
  readonly buttonLabel: Signal<string>;
  readonly starting: Signal<boolean>;
  /** Copying or opening failed: show the message, cancel() and a link instead of the button. */
  readonly manual: Signal<{ readonly message: string; readonly verificationUrl: string } | null>;
  /** Asks for a code, then copies it and opens ClawHub. Call it directly in the click handler. */
  activate(this: void): Promise<void>;
  cancel(this: void): void;
};

/** Sign-in to ClawHub before a draft can be published. Needs an injection context. */
export function createTemplateSignIn(options: {
  state: () => TemplateSignInPresentation | null | undefined;
  flow: () => Pick<TemplateCreator, "startClawHubSignIn" | "cancelClawHubSignIn">;
}): TemplateSignInCard {
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => (destroyed = true));
  const pending = computed(() => {
    const state = options.state();
    return state?.status === "pending" ? state : null;
  });
  const recovery = signal<{ requestId: string; copied: boolean } | null>(null);

  async function activate(): Promise<void> {
    const request = pending();
    if (!request) {
      options.flow().startClawHubSignIn();
      return;
    }
    const isCurrent = () => !destroyed && pending()?.requestId === request.requestId;
    // Both need the click: the browser allows neither later.
    const copy = copyToClipboard(request.userCode, isCurrent);
    let tab: WindowProxy | null = null;
    let copied = false;
    try {
      tab = reserveExternalWindowForDeferredNavigation();
      copied = await copy;
      if (copied && isCurrent() && tab && !tab.closed) {
        tab.location.replace(request.verificationUrl);
        return;
      }
    } catch {
      // The reader copies the code and opens the page by hand.
    }
    tab?.close();
    if (isCurrent()) {
      recovery.set({ requestId: request.requestId, copied });
    }
  }

  return {
    status: computed(() => pending()?.userCode ?? t(statusKey(options.state()?.status))),
    showsCode: computed(() => pending() !== null),
    buttonLabel: computed(() =>
      t(pending() ? "templatesDraft.signInCopyOpen" : "templatesDraft.signIn"),
    ),
    starting: computed(() => options.state()?.status === "starting"),
    manual: computed(() => {
      const request = pending();
      const failure = recovery();
      return request && failure?.requestId === request.requestId
        ? {
            message: t(
              failure.copied
                ? "templatesDraft.signInManualOpen"
                : "templatesDraft.signInManualCopy",
            ),
            verificationUrl: request.verificationUrl,
          }
        : null;
    }),
    activate,
    cancel: () => options.flow().cancelClawHubSignIn(),
  };
}

function statusKey(status: TemplateSignInPresentation["status"] | undefined): string {
  switch (status) {
    case "cancelled":
    case "denied":
      return "templatesDraft.signInCancelled";
    case "expired":
      return "templatesDraft.signInExpired";
    case "failed":
      return "templatesDraft.signInFailed";
    default:
      return "templatesDraft.signInExplanation";
  }
}
