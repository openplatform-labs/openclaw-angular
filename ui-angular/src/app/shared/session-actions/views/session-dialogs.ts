import {
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  inject,
  Injectable,
  type EnvironmentProviders,
} from "@angular/core";
import { provideSessionWorkerStopDialog } from "../../../pages/chat/session-features/substitutes/session-worker-stop-dialog";
import { provideSessionPlacementDialog } from "../../../pages/sessions/state/operations/placement-picker";
import { provideSessionGroupDefaultsDialog } from "../substitutes/session-group-defaults-dialog";

/** The dialogs that session actions open by a function call. Their code loads with the first use. */
export const provideSessionDialogs = (): EnvironmentProviders[] => [
  provideSessionGroupDefaultsDialog({
    load: () =>
      import("./dialogs/session-group-defaults-dialog").then(
        (file) => file.SessionGroupDefaultsDialog,
      ),
  }),
  provideSessionPlacementDialog({
    load: () =>
      import("./dialogs/session-placement-dialog").then((file) => file.SessionPlacementDialog),
  }),
  provideSessionWorkerStopDialog({
    load: () =>
      import("./dialogs/session-worker-stop-dialog").then((file) => file.SessionWorkerStopDialog),
  }),
];

/**
 * Installs the dialogs from a part of the app that is loaded on demand, where the providers of the
 * app would bring this code into the first load. Inject it once wherever session actions start.
 */
@Injectable({ providedIn: "root" })
export class SessionDialogs {
  constructor() {
    const installed = createEnvironmentInjector(
      provideSessionDialogs(),
      inject(EnvironmentInjector),
      "SessionDialogs",
    );
    inject(DestroyRef).onDestroy(() => installed.destroy());
  }
}
