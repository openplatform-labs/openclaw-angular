import {
  DestroyRef,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import type { SessionMoveTarget } from "@openclaw/gateway-protocol";
import { t } from "@ui/i18n/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { CustomDialogOptions } from "../../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { SessionPlacementChoice, type SessionPlacementChoiceOptions } from "./placement-choice";

export type { SessionPlacementSource } from "./placement-choice";

/** Shows the choice inside a surface that is already open. Returns a function that removes it. */
export type SessionPlacementPresentation = (request: {
  title: string;
  choice: SessionPlacementChoice;
  cancel: () => void;
}) => () => void;

export type SessionPlacementTargetOptions = SessionPlacementChoiceOptions & {
  presentation?: SessionPlacementPresentation;
};

type PlacementDialogContent = CustomDialogOptions<
  SessionMoveTarget | null,
  SessionPlacementChoice
>["content"];

let view: { dialogs: DialogService; content: PlacementDialogContent } | undefined;
let active = false;

/**
 * Installs the component that shows a destination choice in a dialog. The component injects
 * DIALOG_REF and finds the SessionPlacementChoice in its `data`.
 */
export function provideSessionPlacementDialog(
  content: PlacementDialogContent,
): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const installed = { dialogs: inject(DialogService), content };
    view = installed;
    inject(DestroyRef).onDestroy(() => {
      if (view === installed) {
        view = undefined;
      }
    });
  });
}

/**
 * Substitute for ui/src/components/session-placement-move-dialog.tsx. Resolves to null when the
 * user cancels, and for a second request while one is open. Rejects when nothing can show it.
 */
export function showSessionPlacementTargetDialog(
  options: SessionPlacementTargetOptions,
): Promise<SessionMoveTarget | null> {
  if (active) {
    return Promise.resolve(null);
  }
  active = true;
  const { presentation } = options;
  return (presentation ? presentInline(options, presentation) : presentDialog(options)).finally(
    () => {
      active = false;
    },
  );
}

async function presentDialog(
  options: SessionPlacementTargetOptions,
): Promise<SessionMoveTarget | null> {
  if (!view) {
    throw new Error(t("sessionsView.actionUnavailable"));
  }
  const choice = new SessionPlacementChoice(options, (target) => dialog.finish(target));
  const dialog = view.dialogs.openCustom<SessionMoveTarget | null, SessionPlacementChoice>({
    label: t(`sessionsView.${options.mode}SessionTitle`),
    content: view.content,
    data: choice,
    cancelValue: null,
  });
  try {
    return await dialog.result;
  } finally {
    choice.close();
  }
}

function presentInline(
  options: SessionPlacementTargetOptions,
  present: SessionPlacementPresentation,
): Promise<SessionMoveTarget | null> {
  return new Promise((resolve, reject) => {
    let release: (() => void) | undefined;
    let settled = false;
    const finish = (target: SessionMoveTarget | null) => {
      if (settled) {
        return;
      }
      settled = true;
      choice.close();
      release?.();
      resolve(target);
    };
    const choice = new SessionPlacementChoice(options, finish);
    try {
      release = present({
        title: t(`sessionsView.${options.mode}SessionTitle`),
        choice,
        cancel: () => finish(null),
      });
      if (settled) {
        release();
      }
    } catch (error) {
      choice.close();
      reject(error instanceof Error ? error : new Error(formatUiError(error)));
    }
  });
}
