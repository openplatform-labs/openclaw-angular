import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { PluginsPageModel } from "../state/plugins-page-state";
import { PluginConsentDialog } from "./plugin-consent-dialog";

/** The consent dialog of the page, while `page.consent` asks for one. */
@Component({
  selector: "app-plugin-consent-host",
  imports: [PluginConsentDialog],
  template: `
    @if (state().consent; as consent) {
      <app-plugin-consent-dialog
        [consent]="consent"
        [inspection]="state().inspection"
        [loading]="state().inspectionLoading"
        [error]="state().inspectionError"
        [canMutate]="page().canMutate()"
        [blockedReason]="blockedReason()"
        [busy]="busy()"
        [iconUrl]="icon().url"
        [iconLoading]="icon().loading"
        [registerIcon]="page().icons.register"
        (dismiss)="page().consent.close()"
        (accept)="page().consent.confirm()"
        (retry)="page().consent.inspect()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginConsentHost {
  readonly page = input.required<PluginsPageModel>();

  protected readonly state = computed(() => this.page().consent.read(), { equal: () => false });
  protected readonly blockedReason = computed(() => {
    const page = this.page();
    return page.accessBlockedReason(page.read().result?.mutationAllowed);
  });
  /** Any change to a plugin blocks another one. */
  protected readonly busy = computed(() => {
    const page = this.page();
    return page.mutationSaving() || Object.values(page.read().busy).some(Boolean);
  });
  protected readonly icon = computed(() => {
    const page = this.page();
    const pluginId = this.state().consent?.pluginId;
    return {
      url: pluginId ? page.read().iconUrls[pluginId] : undefined,
      loading: pluginId !== undefined && page.icons.installed.isLoading(pluginId),
    };
  });
}
