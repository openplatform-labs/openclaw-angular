import { inject, Injector, type FactoryProvider } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import {
  OPENCLAW_ID_LINKER,
  type OpenClawIdLinker,
} from "../../../pages/profile/state/openclaw-id.store";
import { connectOpenClawIdDialogs } from "./dialogs/open-dialog";

/** Lets Profile link an OpenClaw ID with the sign-in of this folder, which loads on demand. */
export function provideOpenClawIdLinker(): FactoryProvider {
  return {
    provide: OPENCLAW_ID_LINKER,
    useFactory: (): OpenClawIdLinker => {
      connectOpenClawIdDialogs(inject(Injector));
      return async (client, signal) => {
        const { linkOpenClawIdToProfile } = await retryControlUiImport(
          () => import("@ui/lib/openclaw-id/link-profile.ts"),
        );
        return signal.aborted ? null : linkOpenClawIdToProfile(client, signal);
      };
    },
  };
}
