import {
  DestroyRef,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import { t } from "@ui/i18n/index.ts";
import type { CustomDialogOptions } from "../../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../../core/dialogs/dialog.service";

export type DialogViewContent = CustomDialogOptions<unknown>["content"];

type DialogViewRequest<T, D> = Omit<CustomDialogOptions<T, D>, "content" | "data"> & {
  /** Creates the state that the view shows. `finish` closes the dialog. */
  createState: (finish: (value: T) => void) => D & { close?(): void };
};

export type DialogView<D> = {
  /** Installs the component that shows the dialog. It injects DIALOG_REF and finds D in `data`. */
  provide(content: DialogViewContent): EnvironmentProviders;
  /**
   * Resolves to `cancelValue` when dismissed, and for a second request while one is open. Rejects
   * while no component is installed.
   */
  open<T>(request: DialogViewRequest<T, D>): Promise<T>;
};

/** A dialog that ui/src modules open with a function, although its view is an Angular component. */
export function createDialogView<D>(): DialogView<D> {
  let view: { dialogs: DialogService; content: DialogViewContent } | undefined;
  let active = false;
  return {
    provide: (content) =>
      provideEnvironmentInitializer(() => {
        const installed = { dialogs: inject(DialogService), content };
        view = installed;
        inject(DestroyRef).onDestroy(() => {
          if (view === installed) {
            view = undefined;
          }
        });
      }),
    open: async ({ createState, ...options }) => {
      if (active) {
        return options.cancelValue;
      }
      if (!view) {
        throw new Error(t("sessionsView.actionUnavailable"));
      }
      active = true;
      let data: ReturnType<typeof createState> | undefined;
      try {
        data = createState((value) => dialog.finish(value));
        const dialog = view.dialogs.openCustom({ ...options, content: view.content, data });
        return await dialog.result;
      } finally {
        active = false;
        data?.close?.();
      }
    },
  };
}
