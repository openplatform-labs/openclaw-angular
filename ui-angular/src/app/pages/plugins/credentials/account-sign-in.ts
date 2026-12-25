import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { WizardLogin } from "../../../shared/step-dialog/wizard-login";
import { PluginArtTile } from "../detail/art-tile";
import type { PluginsPageModel } from "../state/plugins-page-state";

/** The dialog that signs in to an account of a plugin, in the browser or with typed answers. */
@Component({
  selector: "app-plugin-account-sign-in",
  imports: [PluginArtTile, WizardLogin],
  template: `
    <app-wizard-login browserSignIn [login]="page().mcpLogin.dialog" [signInIcon]="icon" />
    <ng-template #icon>
      <app-plugin-art-tile
        [slug]="pluginId()"
        [name]="name()"
        [iconUrl]="iconUrl()"
        [loading]="page().icons.installed.isLoading(pluginId())"
        [registerIcon]="page().icons.register"
        (iconError)="page().icons.installed.handleError(pluginId())"
      />
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginAccountSignIn {
  readonly page = input.required<PluginsPageModel>();

  private readonly state = computed(() => this.page().read(), { equal: () => false });
  protected readonly pluginId = computed(
    () => this.page().mcpLogin.subject() ?? this.state().detail?.pluginId ?? "",
  );
  protected readonly name = computed(
    () => this.page().mcpLogin.dialog.state().authLabel ?? this.pluginId(),
  );
  protected readonly iconUrl = computed(() => this.state().iconUrls[this.pluginId()]);
}
