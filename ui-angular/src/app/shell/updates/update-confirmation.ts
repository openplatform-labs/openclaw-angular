import {
  DestroyRef,
  EnvironmentInjector,
  inject,
  provideEnvironmentInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import {
  isStaleChunkImportError,
  retryControlUiImport,
  scheduleStaleChunkReload,
} from "@ui/app/stale-chunk-reload.ts";
import { UserFacingError } from "@ui/lib/connection-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { registerUpdateConfirmation } from "../frame/substitutes/update-confirmation";

/** Like confirmAndStartUpdate() in ui/src/app/update-confirmation.ts for its own import. */
async function loadUpdateDialog() {
  try {
    return await retryControlUiImport(() => import("./open-update-dialog"));
  } catch (error) {
    if (!isStaleChunkImportError(error)) {
      throw error;
    }
    void scheduleStaleChunkReload();
    throw new UserFacingError(t("lazyView.staleSubtitle"), { cause: error });
  }
}

/** Installs the update dialog that confirmAndStartUpdate() of ui/src opens. */
export function provideUpdateConfirmation(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const injector = inject(EnvironmentInjector);
    const unregister = registerUpdateConfirmation(async (params) => {
      const { openUpdateDialog } = await loadUpdateDialog();
      await openUpdateDialog(params, injector);
    });
    inject(DestroyRef).onDestroy(unregister);
  });
}
