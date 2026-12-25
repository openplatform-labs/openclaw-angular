import { computed, signal, type Signal } from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionVisibility } from "@ui/pages/new-session/create-params.ts";
import type { DraftSubmissionFlow } from "@ui/pages/new-session/draft-submission-flow.ts";
import { createMediaQuerySource } from "../../../shared/content/platform";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** The composer sits at the bottom of the page, so its incognito notice has no room. */
export const NEW_SESSION_DOCKED_LAYOUT_QUERY =
  "(max-width: 768px), (max-width: 932px) and (max-height: 500px) and (orientation: landscape)";

export type VisibilityToggle = {
  readonly mode: "draft" | "incognito";
  readonly active: boolean;
  readonly disabled: boolean;
  readonly label: string;
  /** Tooltip. For incognito the reason why it cannot be used, if there is one. */
  readonly description: string;
  readonly ariaLabel: string;
  toggle(): void;
};

export type VisibilityControl = {
  readonly visibility: Signal<NewSessionVisibility>;
  readonly toggles: Signal<readonly VisibilityToggle[]>;
  /** The explanation that opens by itself where the notice has no room. */
  readonly noteOpen: Signal<boolean>;
  setNoteOpen(open: boolean): void;
};

/** Incognito and "start as draft". `submission` tracks the page owner; call in its context. */
export function createVisibilityControl(options: {
  readonly submission: () => DraftSubmissionFlow;
  /** The Gateway can create a session that is not started. */
  readonly draftAvailable: () => boolean;
}): VisibilityControl {
  const { submission } = options;
  const docked = createMediaQuerySource(NEW_SESSION_DOCKED_LAYOUT_QUERY);
  const noteOpen = signal(false);
  const visibility = computed(() => submission().visibility);

  const toggle = (mode: VisibilityToggle["mode"]): VisibilityToggle => {
    const flow = submission();
    const isActive = () => flow.visibility === mode;
    const readReason = () => (mode === "incognito" ? flow.incognitoDisabledReason() : undefined);
    const isDisabled = () =>
      flow.submitting || Boolean(flow.pendingPlacement.sessionKey) || Boolean(readReason());
    const label = t(mode === "draft" ? "newSession.draft" : "sessionsView.incognitoLabel");
    const description =
      mode === "draft"
        ? t("newSession.draftDescription")
        : (readReason() ?? t("sessionsView.incognitoDescriptionTooltip"));
    return {
      mode,
      active: isActive(),
      disabled: isDisabled(),
      label,
      description,
      ariaLabel: mode === "draft" ? `${label}: ${description}` : label,
      toggle: () => {
        // Leaving incognito is published only when the private draft is gone, so ask the draft.
        if (!isDisabled()) {
          flow.setVisibility(isActive() ? "normal" : mode);
          noteOpen.set(flow.visibility === "incognito" && docked.read());
        }
      },
    };
  };

  return {
    visibility,
    toggles: computed(() => [
      ...(options.draftAvailable() || visibility() === "draft" ? [toggle("draft")] : []),
      toggle("incognito"),
    ]),
    noteOpen: noteOpen.asReadonly(),
    setNoteOpen: (open) => noteOpen.set(open),
  };
}
