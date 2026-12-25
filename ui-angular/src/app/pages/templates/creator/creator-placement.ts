import { computed, effect, untracked, type Signal } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
// Its package alias covers TypeScript files only.
import { isTemplatesDraftsReadParams } from "@openclaw-src/../packages/gateway-protocol/src/compiled/protocol.generated/validators-workspaces.js";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { templateCreatorFlow } from "@ui/pages/templates/creator-flow.ts";
import {
  templateCreatorOwner,
  type TemplateCreator,
  type TemplateReviewTarget,
} from "@ui/pages/templates/creator-publication.ts";
import { templateDraftUnavailableReason } from "@ui/pages/templates/draft-navigation.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { storeSignal } from "../../../core/state/store-signal";

registerEnglishCatalog(registerTemplateCreatorEnglish);

/** The draft of the chat's composer area: the owner's flow when it belongs to this session. */
export function createTemplateCreatorSidebarReview(options: {
  context: ApplicationContext;
  /** Undefined shows a draft of any session. */
  sessionKey: () => string | undefined;
}): Signal<TemplateCreator | null> {
  const owner = templateCreatorOwner(options.context);
  const flow = storeSignal(owner, () => owner.flow, { equal: Object.is });
  return subscribableVisible(flow, (state) => {
    const sessionKey = options.sessionKey();
    return (
      !state.inlineReview &&
      (!sessionKey || state.sessionKey === sessionKey) &&
      Boolean(state.review || (state.hasActiveDraft && state.error))
    );
  });
}

function subscribableVisible(
  flow: Signal<TemplateCreator | null>,
  isVisible: (state: TemplateCreator) => boolean,
): Signal<TemplateCreator | null> {
  const live = subscribableSignal(flow, (owner) => owner);
  return computed(() => {
    const state = live();
    return state && isVisible(state) ? state : null;
  });
}

export type TemplateInlineReview =
  /** The configuration is still loading: show nothing. */
  | { readonly status: "loading" }
  | { readonly status: "invalid" | "unavailable"; readonly message: string }
  | { readonly status: "ready"; readonly flow: TemplateCreator };

/** The draft a tool call names. Null when the call is not for this session, agent or format. */
export function templateReviewTarget(
  value: unknown,
  sessionKey: string,
  agentId: string | undefined,
): TemplateReviewTarget | null {
  const payload = asOptionalRecord(value);
  const target = { agentId: payload?.["agentId"], draftId: payload?.["draftId"] };
  return payload?.["sessionKey"] === sessionKey &&
    (!agentId || target.agentId === agentId) &&
    isTemplatesDraftsReadParams(target)
    ? { ...target, sessionKey }
    : null;
}

/** A review inside the transcript. It reads the draft again on every connection. */
export function createTemplateCreatorInlineReview(options: {
  context: ApplicationContext;
  payload: () => unknown;
  sessionKey: () => string;
  agentId: () => string | undefined;
}): Signal<TemplateInlineReview> {
  const { context } = options;
  const target = computed(
    () => templateReviewTarget(options.payload(), options.sessionKey(), options.agentId()),
    {
      equal: (left, right) =>
        left === right ||
        (left !== null &&
          right !== null &&
          left.agentId === right.agentId &&
          left.draftId === right.draftId &&
          left.sessionKey === right.sessionKey),
    },
  );
  const snapshot = storeSignal(context.gateway, () => context.gateway.snapshot);
  const config = storeSignal(context.runtimeConfig, () => context.runtimeConfig.state);
  const unavailable = computed(() => {
    snapshot();
    config();
    return templateDraftUnavailableReason(context);
  });
  const client = computed(() => snapshot().client);
  const ready = computed(() => (unavailable() ? null : target()));
  const flow = computed(() => {
    const current = ready();
    return current ? untracked(() => templateCreatorFlow(context, current)) : null;
  });
  effect((onCleanup) => {
    client();
    const current = ready();
    const owner = flow();
    if (current && owner) {
      untracked(() => owner.hydrate(current.agentId, current.draftId, current.sessionKey));
      onCleanup(() => owner.retirePresentation());
    }
  });
  return computed(() => {
    if (!target()) {
      return { status: "invalid", message: t("templatesDraft.invalidTarget") };
    }
    const reason = unavailable();
    if (reason === "loading") {
      return { status: "loading" };
    }
    if (reason) {
      return {
        status: "unavailable",
        message: t(
          reason === "disabled"
            ? "templatesDraft.reviewDisabled"
            : "templatesDraft.reviewUnavailable",
        ),
      };
    }
    const owner = flow();
    return owner ? { status: "ready", flow: owner } : { status: "loading" };
  });
}
