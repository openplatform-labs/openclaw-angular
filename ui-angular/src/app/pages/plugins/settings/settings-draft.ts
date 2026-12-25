import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { ConfigStructuredDraft } from "../../../shared/config-form/config-structured-draft";
import type { AskAboutSetting, ResolveCredential } from "./setting-row";
import { type PluginPermissionFields, PluginSettingsGroups } from "./settings-groups";

/**
 * The settings of a plugin that has none yet and cannot do without some. Nothing is saved until all
 * that are required are filled in.
 */
@Component({
  selector: "app-plugin-settings-draft",
  imports: [PluginSettingsGroups],
  template: `
    <openclaw-plugin-settings-groups
      [params]="inner()"
      [query]="query()"
      [permissions]="permissions()"
      [permissionsKnown]="permissionsKnown()"
      [ask]="ask()"
      [resolveCredential]="resolveCredential()"
    />
    @if (state().error; as error) {
      <p class="plugin-editor__error" role="alert" [id]="errorId()">{{ error }}</p>
    }
  `,
  styleUrl: "./styles/settings-editor.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsDraft extends ConfigStructuredDraft {
  readonly query = input("");
  readonly permissions = input<PluginPermissionFields | null>(null);
  readonly permissionsKnown = input(true);
  readonly ask = input<AskAboutSetting>();
  readonly resolveCredential = input<ResolveCredential>();
}
