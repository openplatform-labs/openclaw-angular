import { signal, untracked } from "@angular/core";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { configTargetIdFromHash } from "@ui/pages/config/route-data.ts";
import { CLOUD_WORKERS_SETTINGS } from "@openclaw-src/shared/control-ui-settings/pages/cloud-workers.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { NavigationService } from "../../../core/routing/navigation.service";

/** Links between a profile field's address and the open editor. */
export function createCloudWorkerProfileLink(reveal: () => boolean, options?: AdapterOptions) {
  const navigation = adapterInjector(createCloudWorkerProfileLink, options).get(NavigationService);
  const target = signal<string | null>(null);
  return {
    /** The field to bring into view, once the editor could be opened for it. */
    target: target.asReadonly(),
    follow(): void {
      const id = configTargetIdFromHash(navigation.location().hash);
      if (
        !id?.startsWith("cloudWorkersPage.profile.") ||
        !Object.hasOwn(CLOUD_WORKERS_SETTINGS.settings, id)
      ) {
        target.set(null);
      } else if (id !== untracked(target) && untracked(reveal)) {
        target.set(id);
      }
    },
    /** Takes the field out of the address, so closing the editor is not undone by it. */
    dismiss(): void {
      const location = untracked(navigation.location);
      const id = untracked(target);
      if (id && configTargetIdFromHash(location.hash) === id) {
        void navigation.replace("cloud-workers", { ...location, hash: "" });
      }
    },
    openInAdvanced(profileId: string): void {
      const id = configSettingId(["cloudWorkers", "profiles", profileId]);
      void navigation.navigate("advanced", {
        search: "?section=cloudWorkers",
        hash: id && `#${id}`,
      });
    },
  };
}
