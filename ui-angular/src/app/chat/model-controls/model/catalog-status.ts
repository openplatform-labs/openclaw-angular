import { resolveModelRuntimeRoute } from "@openclaw-src/shared/model-runtime-route.js";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerModelProviderAuthEnglish } from "@ui/i18n/locales/en-model-provider-auth.ts";
import type { ChatModelCatalogState } from "@ui/lib/model-catalog-store.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isModelCatalogLoading } from "@ui/pages/chat/components/chat-model-catalog-presentation.ts";
import type { ChatModelPickerOption } from "@ui/pages/chat/components/chat-model-picker-options.ts";
import { FAVORITES_GROUP, type ModelGroup } from "./model-groups";

registerEnglishCatalog(registerModelControlsEnglish);
registerEnglishCatalog(registerModelProviderAuthEnglish);

export interface CatalogAction {
  readonly label: string;
  readonly disabled: boolean;
  run(): void;
}

export interface CatalogStatus {
  readonly status: ChatModelCatalogState["status"];
  readonly label: string;
  /** Nothing else is shown. */
  readonly empty: boolean;
  readonly retry: CatalogAction | undefined;
  readonly setup: CatalogAction | undefined;
}

/**
 * Why the list of models is empty or old. Null when there is nothing to say.
 *
 * Port of ui/src/pages/chat/components/chat-model-catalog-state.tsx.
 */
export function resolveCatalogStatus(options: {
  readonly state: ChatModelCatalogState | undefined;
  readonly hasOptions: boolean;
  readonly hasSelectableOptions: boolean;
  readonly onSetup?: () => void;
  readonly errorLabel?: string;
  readonly retry?: { readonly disabled: boolean; run(): void };
}): CatalogStatus | null {
  const { state, hasOptions, hasSelectableOptions, onSetup, retry } = options;
  if (
    !state ||
    isModelCatalogLoading(state) ||
    (state.status === "ready" && hasSelectableOptions)
  ) {
    return null;
  }
  const { status } = state;
  const label =
    status === "offline"
      ? t("common.offline")
      : status === "error"
        ? hasOptions
          ? t("chat.modelControls.modelsRefreshFailed")
          : (options.errorLabel ?? t("chat.modelControls.modelsUnavailable"))
        : t(
            state.modelSelectionPolicy?.restricted
              ? "chat.modelControls.noPermittedModels"
              : "chat.modelControls.noModelsAvailable",
          );
  return {
    status,
    label,
    empty: !hasOptions,
    retry:
      status === "error" && retry
        ? { label: t("common.retry"), disabled: retry.disabled, run: () => retry.run() }
        : undefined,
    setup:
      status === "ready" && onSetup
        ? {
            label: t("chat.modelControls.emptyModelsAction"),
            disabled: false,
            run: () => onSetup(),
          }
        : undefined,
  };
}

const CLAUDE_LOGIN = "claude auth login";

export interface ModelAuthState {
  readonly provider: string;
  readonly failed: boolean;
  /** Commands are shown as code. */
  readonly text: readonly { readonly text: string; readonly code: boolean }[];
  readonly setupLabel: string;
}

/**
 * Set when no model of the shown provider can be used before a sign-in.
 *
 * Port of ui/src/pages/chat/components/chat-model-auth-state.tsx.
 */
export function resolveModelAuthState(
  groups: readonly (readonly [string, ModelGroup])[],
  search: { readonly providerOpen: (provider: string) => boolean; readonly filtering: boolean },
): ModelAuthState | null {
  const open = groups.filter(([provider]) => search.providerOpen(provider));
  const [provider, group] = open.length === 1 && open[0] ? open[0] : [];
  const options: readonly ChatModelPickerOption[] = group ? [...group.lead, ...group.more] : [];
  if (
    provider === undefined ||
    provider === FAVORITES_GROUP ||
    search.filtering ||
    !options.length ||
    !options.every(
      ({ disabled, unavailableReason }) =>
        disabled && (unavailableReason === "missing-auth" || unavailableReason === "auth-failed"),
    )
  ) {
    return null;
  }
  const failed = options.some((option) => option.unavailableReason === "auth-failed");
  const claude = options.every(
    (option) =>
      resolveModelRuntimeRoute(
        option.provider,
        option.agentRuntimeId ?? option.agentRuntime ?? undefined,
      ) === "claudeCli",
  );
  return {
    provider,
    failed,
    text: claude
      ? t("chat.modelControls.claudeCliNotReady")
          .split(CLAUDE_LOGIN)
          .flatMap((text, index) => [
            ...(index > 0 ? [{ text: CLAUDE_LOGIN, code: true }] : []),
            ...(text ? [{ text, code: false }] : []),
          ])
      : [
          {
            text: t(failed ? "modelSetup.failure.auth" : "modelSetup.candidates.signInNeeded"),
            code: false,
          },
        ],
    setupLabel: t(
      claude
        ? "chat.modelControls.emptyModelsAction"
        : failed
          ? "connection.browserSignIn.action"
          : "channels.hub.setUp",
    ),
  };
}
