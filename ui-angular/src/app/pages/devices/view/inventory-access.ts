import { computed, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { DevicesPageStore } from "../state/devices-page.store";

/** Whether devices can be changed now. Call it where `inject()` works. */
export function inventoryAccess() {
  const store = inject(DevicesPageStore);
  return {
    locked: computed(
      () => store.inventorySaving() || !store.connected() || !store.canManagePairing(),
    ),
    deniedReason: computed(() =>
      store.connected() && !store.canManagePairing()
        ? t("devices.readOnly.pairingRequiredTooltip")
        : null,
    ),
  };
}
