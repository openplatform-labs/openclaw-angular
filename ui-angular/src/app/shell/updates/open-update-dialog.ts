import { DOCUMENT } from "@angular/common";
import {
  ApplicationRef,
  createComponent,
  DestroyRef,
  inputBinding,
  untracked,
  type ComponentRef,
  type EnvironmentInjector,
} from "@angular/core";
import type { ConfirmAndStartUpdateParams } from "@ui/app/update-confirmation.ts";
import { UpdateDialog } from "./update-dialog.component";
import { UpdateFlow } from "./update-flow";

/** The sidebar card shows less while the dialog tells the same. */
const OPEN_CLASS = "update-dialog-open";

let dialogOpen = false;

/** Resolves when the dialog closes. A request while it is open does nothing. */
export async function openUpdateDialog(
  params: ConfirmAndStartUpdateParams,
  injector: EnvironmentInjector,
): Promise<void> {
  if (dialogOpen || injector.destroyed || (!params.existingRun && !params.isCurrentTarget())) {
    return;
  }
  const application = injector.get(ApplicationRef);
  const { body } = injector.get(DOCUMENT);
  dialogOpen = true;
  body.classList.add(OPEN_CLASS);
  await new Promise<void>((resolve) => {
    let dialog: ComponentRef<UpdateDialog> | undefined;
    let stopWaiting: (() => void) | undefined;
    const flow = new UpdateFlow(params, () => {
      stopWaiting?.();
      dialog?.destroy();
      body.classList.remove(OPEN_CLASS);
      dialogOpen = false;
      resolve();
    });
    if (untracked(flow.closed)) {
      return;
    }
    stopWaiting = injector.get(DestroyRef).onDestroy(() => flow.close());
    dialog = createComponent(UpdateDialog, {
      environmentInjector: injector,
      bindings: [inputBinding("flow", () => flow)],
    });
    body.append(dialog.location.nativeElement);
    application.attachView(dialog.hostView);
  });
}
