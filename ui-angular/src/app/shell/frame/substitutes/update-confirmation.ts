import type { ConfirmAndStartUpdateParams } from "@ui/app/update-confirmation.ts";

type ConfirmUpdate = (params: ConfirmAndStartUpdateParams) => Promise<void>;

let confirmUpdate: ConfirmUpdate | undefined;

/** Called once by the part of the shell that shows the update dialog. */
export function registerUpdateConfirmation(confirm: ConfirmUpdate): () => void {
  confirmUpdate = confirm;
  return () => {
    if (confirmUpdate === confirm) {
      confirmUpdate = undefined;
    }
  };
}

/**
 * Replaces ui/src/app/update-confirmation.runtime.tsx. Without a registered dialog it rejects, so
 * that no update starts unconfirmed.
 */
export async function confirmAndStartUpdateRuntime(
  params: ConfirmAndStartUpdateParams,
): Promise<void> {
  if (!confirmUpdate) {
    throw new Error("The update confirmation is not registered.");
  }
  await confirmUpdate(params);
}
