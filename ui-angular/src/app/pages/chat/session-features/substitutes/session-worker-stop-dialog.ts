import { signal, type EnvironmentProviders } from "@angular/core";
import { registerSessionMachineDetailsEnglish } from "@ui/i18n/locales/en-session-machine-details.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createDialogView, type DialogViewContent } from "./dialog-view";

registerEnglishCatalog(registerSessionMachineDetailsEnglish);

export type SessionWorkerStopOptions = {
  description: string;
  title?: string;
  /** "retry" keeps the dialog open. */
  confirm: () => Promise<"close" | "retry">;
};

/** The state of the dialog that asks before the machine of a session is stopped. */
export class SessionWorkerStop {
  readonly #pending = signal(false);
  readonly title: string;
  readonly description: string;
  /** The machine is being stopped; the dialog cannot be dismissed meanwhile. */
  readonly pending = this.#pending.asReadonly();

  constructor(
    private readonly options: SessionWorkerStopOptions,
    private readonly finish: () => void,
  ) {
    this.title = options.title ?? t("sessionsView.workerStopTitle");
    this.description = options.description;
  }

  async confirm(): Promise<void> {
    if (this.#pending()) {
      return;
    }
    this.#pending.set(true);
    try {
      if ((await this.options.confirm()) === "close") {
        this.finish();
      }
    } finally {
      this.#pending.set(false);
    }
  }
}

const dialog = createDialogView<SessionWorkerStop>();

/** Installs the component that shows a SessionWorkerStop, found in the data of DIALOG_REF. */
export const provideSessionWorkerStopDialog = (content: DialogViewContent): EnvironmentProviders =>
  dialog.provide(content);

/** Substitute for ui/src/pages/chat/components/session-worker-stop-dialog.tsx. */
export function showSessionWorkerStopDialog(options: SessionWorkerStopOptions): Promise<void> {
  let state: SessionWorkerStop | undefined;
  return dialog.open<void>({
    label: options.title ?? t("sessionsView.workerStopTitle"),
    cancelValue: undefined,
    canCancel: () => !state?.pending(),
    createState: (finish) => (state = new SessionWorkerStop(options, () => finish(undefined))),
  });
}
