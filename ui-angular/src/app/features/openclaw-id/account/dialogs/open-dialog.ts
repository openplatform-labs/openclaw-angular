import { ApplicationRef, inject, type Injector, runInInjectionContext } from "@angular/core";
import { openClawIdFeatureSignal } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import type { CustomDialogOptions } from "../../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../../core/dialogs/dialog.service";

let presenter: DialogService | undefined;

/**
 * Lets the `show…Dialog` functions, which modules of ui/src call too, reach DialogService. Everything
 * that leads to an OpenClaw ID dialog calls it first: the sidebar, the linker and the inbox action.
 */
export function connectOpenClawIdDialogs(injector: Injector): void {
  runInInjectionContext(injector, () => {
    const dialogs = inject(DialogService);
    if (presenter === dialogs) {
      return;
    }
    presenter = dialogs;
    inject(ApplicationRef).onDestroy(() => {
      if (presenter === dialogs) {
        presenter = undefined;
      }
    });
  });
}

/** What a dialog shows. The component gets it with `injectDialogState(TheClass)`. */
export interface OpenClawIdDialogState {
  /** Called once the dialog is open. */
  start?(): void;
  /** Called when the dialog has closed, whoever closed it. Drop codes and secrets here. */
  close?(): void;
}

type OpenClawIdDialogOptions<T> = Omit<CustomDialogOptions<T>, "content" | "data"> & {
  readonly content: CustomDialogOptions<T>["content"];
  /** `finish` closes the dialog with a result. */
  readonly createState: (finish: (value: T) => void) => OpenClawIdDialogState;
};

/**
 * Opens a dialog of the OpenClaw ID. Resolves to `cancelValue` when it is dismissed, and when
 * `signal` ends. Without a `signal` it lives as long as the feature is on in the sidebar.
 */
export async function showOpenClawIdDialog<T>({
  createState,
  ...options
}: OpenClawIdDialogOptions<T>): Promise<T> {
  const signal = options.signal ?? openClawIdFeatureSignal();
  if (signal.aborted) {
    return options.cancelValue;
  }
  if (!presenter) {
    throw new Error("Couldn’t open this dialog. Try opening it again.");
  }
  const state = createState((value) => dialog.finish(value));
  const dialog = presenter.openCustom<T>({ ...options, signal, data: state });
  dialog.onSettled(() => state.close?.());
  state.start?.();
  return dialog.result;
}
