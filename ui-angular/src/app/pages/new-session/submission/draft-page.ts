import {
  assertInInjectionContext,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  resolveLobsterPetMode,
  resolveLobsterRunOutcome,
} from "@ui/components/lobster-pet-contract.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { focusChatComposerFromKeydown } from "@ui/pages/chat/chat-pane-shared.ts";
import { createNewSessionTitle } from "@ui/pages/new-session/draft-title.ts";
import { restoredInstantThreadPage } from "@ui/pages/new-session/instant-thread-restore.ts";
import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
import { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createPageHost, type NewSessionHost } from "./page-host";
import { createPresentationAction } from "./submission-action";

export type NewSessionDraftPageOptions = {
  /** Route data. Undefined while the address loads: what the user types until then is kept. */
  readonly data: Signal<NewSessionRouteData | undefined>;
  /** The element of the page component. */
  readonly element: HTMLElement;
  /** Loads the code of the submission views once the user turns to the composer. */
  readonly preloadSubmission?: () => void;
};

export type NewSessionDraftPage = {
  /**
   * The draft on screen. It changes in place, so this signal notifies on every publication, and a
   * `computed` that reads it is up to date. A failed background creation brings its own back.
   */
  readonly owner: Signal<NewSessionPageOwner>;
  /** The page shows nothing before its draft is connected. */
  readonly connected: Signal<boolean>;
  /** A creation runs, or is about to: the start button has to look busy at once. */
  readonly submitting: Signal<boolean>;
  focusComposer(): void;
};

type Draft = { readonly owner: NewSessionPageOwner; readonly host: NewSessionHost };

/** By the page that ui/src keeps while a creation runs in the background. */
const drafts = new WeakMap<HTMLElement, Draft>();

function createDraft(data: NewSessionRouteData | undefined): Draft {
  const host = createPageHost(() => owner.focusComposer());
  const owner = new NewSessionPageOwner(host.page);
  const draft = { owner, host };
  host.setData(data);
  drafts.set(host.page, draft);
  return draft;
}

function restoredDraft(data: NewSessionRouteData | undefined): Draft | undefined {
  const page = restoredInstantThreadPage(data);
  return page && drafts.get(page);
}

type SessionFacts = {
  readonly defaults: readonly [string, unknown][];
  readonly groupStatus: unknown;
  readonly petMode: unknown;
  readonly runOutcome: unknown;
};

function readSessionFacts({ gateway, sessions }: ApplicationContext): SessionFacts {
  const { result } = sessions.state;
  return {
    defaults: Object.entries(result?.defaults ?? {}),
    groupStatus: sessions.groupsStatus(),
    petMode: resolveLobsterPetMode(!gateway.snapshot.offlineStable, result?.sessions),
    runOutcome: resolveLobsterRunOutcome(result?.sessions),
  };
}

function sameSessionFacts(previous: SessionFacts, next: SessionFacts): boolean {
  return (
    previous.groupStatus === next.groupStatus &&
    previous.petMode === next.petMode &&
    previous.runOutcome === next.runOutcome &&
    previous.defaults.length === next.defaults.length &&
    previous.defaults.every(
      ([key, value], index) =>
        key === next.defaults[index]?.[0] && value === next.defaults[index]?.[1],
    )
  );
}

/**
 * Runs the draft of the New Session page: NewSessionPageOwner of ui/src with the parts of
 * new-session-page.tsx that are not markup. Call it in the constructor of the page component.
 */
export function createNewSessionDraftPage(
  options: NewSessionDraftPageOptions,
): NewSessionDraftPage {
  assertInInjectionContext(createNewSessionDraftPage);
  const context = inject(APPLICATION_CONTEXT);
  const injector = inject(Injector);
  const { element } = options;
  const { ownerDocument } = element;

  const initial = untracked(options.data);
  const restoredFirst = restoredDraft(initial);
  const shown = signal<Draft>(restoredFirst ?? createDraft(initial));
  const revision = signal(0);
  const connected = signal(false);
  let restored = restoredFirst !== undefined;
  let unmount: (() => void) | undefined;

  const mount = ({ owner, host }: Draft): (() => void) => {
    owner.context = context;
    const release = host.mount(element, injector);
    const stopRevision = owner.subscribe(() =>
      untracked(() => {
        revision.update((count) => count + 1);
        connected.set(owner.isConnected);
      }),
    );
    let facts = readSessionFacts(context);
    const stopFacts = context.sessions.subscribe(() => {
      const next = readSessionFacts(context);
      if (!sameSessionFacts(facts, next)) {
        facts = next;
        owner.changed();
      }
    });
    const stopKeys = listen(
      ownerDocument,
      "keydown",
      (event) =>
        focusChatComposerFromKeydown(
          element,
          event,
          owner.submission.composerTextarea.getTextarea(),
        ),
      true,
    );
    const stopUnload = listen(ownerDocument.defaultView!, "beforeunload", owner.flushDraft);
    const presentSubmit: NewSessionPageOwner["presentSubmit"] = (operation) =>
      submission.submit(operation);
    owner.presentSubmit = presentSubmit;
    const title = createNewSessionTitle(() => ({
      context: owner.context,
      data: owner.data,
      place: owner.place,
      submission: owner.submission,
      dictating: owner.dictation.active,
    }));
    const composing = (value: boolean) => () => title.setComposing(value);
    const stopComposition = [
      listen(element, "compositionstart", composing(true)),
      listen(element, "compositionend", composing(false)),
      listen(element, "focusout", composing(false)),
    ];
    const stop = () => {
      for (const stopListener of [stopFacts, stopKeys, stopUnload, ...stopComposition]) {
        stopListener();
      }
      owner.browser.close();
      try {
        owner.disconnect();
      } finally {
        title.dispose();
        if (owner.titlePreparation === title) {
          owner.titlePreparation = undefined;
        }
        if (owner.presentSubmit === presentSubmit) {
          owner.presentSubmit = undefined;
        }
        stopRevision();
        release();
        connected.set(false);
      }
    };
    try {
      owner.connect();
    } catch (error) {
      stop();
      throw error;
    }
    connected.set(owner.isConnected);
    owner.titlePreparation = title;
    title.synchronize();
    return stop;
  };

  const replace = (draft: Draft) => {
    unmount?.();
    unmount = undefined;
    shown.set(draft);
    unmount = mount(draft);
  };
  const show = (data: NewSessionRouteData | undefined) => {
    const current = untracked(shown);
    const returning = restoredDraft(data);
    if (returning) {
      restored = true;
      if (returning !== current || !unmount) {
        replace(returning);
      }
    } else if (restored && current.host.data !== data) {
      // A draft that came back belongs to its own address only.
      restored = false;
      replace(createDraft(data));
    } else if (!unmount) {
      current.host.setData(data);
      replace(current);
    } else if (current.host.data !== data) {
      current.host.setData(data);
      current.owner.retireSubmissionPresentation();
      current.owner.browser.close();
      current.owner.changed();
    }
  };

  const owner = computed(
    () => {
      revision();
      return shown().owner;
    },
    // The owner changes in place.
    { equal: () => false },
  );
  const submission = createPresentationAction(
    owner,
    (current) => current.submissionLifetime,
    (current, error) => current.submission.setError(formatUiError(error)),
  );

  effect(() => {
    const data = options.data();
    untracked(() => show(data));
  });

  if (options.preloadSubmission) {
    const preload = options.preloadSubmission;
    const intents = (["pointerdown", "keydown"] as const).map((type) =>
      listen(
        element,
        type,
        (event) => {
          // Someone who only picks a model does not send yet.
          if (
            event.target instanceof Element &&
            event.target.closest(".chat-composer-model-control")
          ) {
            return;
          }
          stopIntents();
          preload();
        },
        true,
      ),
    );
    const stopIntents = () => intents.forEach((stop) => stop());
    inject(DestroyRef).onDestroy(stopIntents);
  }

  inject(DestroyRef).onDestroy(() => {
    unmount?.();
    unmount = undefined;
  });

  return {
    owner,
    connected: connected.asReadonly(),
    submitting: computed(() => submission.saving() || owner().submission.submitting),
    focusComposer: () => untracked(shown).owner.focusComposer(),
  };
}
