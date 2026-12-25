import {
  DestroyRef,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import type {
  ConfirmDialogChoice,
  ConfirmDialogChoiceOptions,
  ConfirmDialogOptions,
  InputDialogOptions,
} from "./dialog-ref";
import { DialogService } from "./dialog.service";

export type {
  ConfirmDialogChoice,
  ConfirmDialogChoiceOptions,
  ConfirmDialogOptions,
  ConfirmDialogSkipPreference,
  ConfirmDialogView,
} from "./dialog-ref";

let presenter: DialogService | undefined;

/** Lets the functions below, which ui/src modules call outside injection, reach DialogService. */
export function provideUiDialogs(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const dialogs = inject(DialogService);
    presenter = dialogs;
    inject(DestroyRef).onDestroy(() => {
      if (presenter === dialogs) {
        presenter = undefined;
      }
    });
  });
}

function present<T>(open: (dialogs: DialogService) => Promise<T>): Promise<T> {
  return presenter
    ? open(presenter)
    : Promise.reject(new Error("Dialogs are unavailable: provideUiDialogs() is not installed."));
}

export function showConfirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return present((dialogs) => dialogs.confirm(options));
}

export function showConfirmChoiceDialog(
  options: ConfirmDialogChoiceOptions,
): Promise<ConfirmDialogChoice> {
  return present((dialogs) => dialogs.choice(options));
}

export function showInputDialog(options: InputDialogOptions): Promise<string | null> {
  return present((dialogs) => dialogs.input(options));
}
