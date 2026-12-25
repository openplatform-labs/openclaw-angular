import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ControlUiSettingsComponents } from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import { lobsterPetSeed } from "@ui/components/lobster-pet-contract.ts";
import { createLobsterPetLook, lobsterLookStyle } from "@ui/components/lobster-pet-identity.ts";
import type { PluginSettingId } from "@ui/plugins/plugin-setting-id.ts";
import { LobsterDirective } from "../../brand/lobster.directive";
import { SettingsNavRow } from "../../settings-kit/settings-nav-row";
import { SettingsRow } from "../../settings-kit/settings-row";
import { SettingsSection } from "../../settings-kit/settings-section";
import { PluginNode } from "./plugin-node.directive";

type Props<K extends keyof ControlUiSettingsComponents> = Parameters<
  ControlUiSettingsComponents[K]
>[1];
/** The setting is one that the manifest of the plugin declares. */
export type AdmittedRow<P> = Omit<P, "setting"> & { readonly setting: PluginSettingId | undefined };

@Component({
  selector: "app-plugin-settings-section",
  imports: [PluginNode, SettingsSection],
  template: `
    <app-settings-section [heading]="props().title"
      ><ng-container [appPluginNode]="props().content"
    /></app-settings-section>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsSection {
  readonly props = input.required<Props<"mountSection">>();
}

@Component({
  selector: "app-plugin-settings-row",
  imports: [PluginNode, SettingsRow],
  template: `
    @let row = props();
    <app-settings-row
      [setting]="row.setting"
      [info]="row.info === true"
      [label]="row.title"
      [description]="text()"
    >
      @if (markup(); as description) {
        <span data-row-description><ng-container [appPluginNode]="description" /></span>
      }
      <ng-container [appPluginNode]="row.control" />
    </app-settings-row>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsRow {
  readonly props = input.required<AdmittedRow<Props<"mountRow">>>();

  protected readonly text = computed(() => {
    const { description } = this.props();
    return typeof description === "string" ? description : undefined;
  });
  protected readonly markup = computed(() => {
    const { description } = this.props();
    return typeof description === "string" ? undefined : description;
  });
}

@Component({
  selector: "app-plugin-settings-navigation",
  imports: [SettingsNavRow],
  template: `
    @let row = props();
    <button
      appSettingsNavRow
      [setting]="row.setting"
      [info]="row.info === true"
      [label]="row.title"
      (navigate)="row.onClick()"
    ></button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsNavigation {
  readonly props = input.required<AdmittedRow<Props<"mountNavigation">>>();
}

@Component({
  selector: "app-plugin-settings-lobster",
  imports: [LobsterDirective],
  template: `
    @let pet = props();
    <div [style]="style()">
      <svg
        [appLobster]="look()"
        [sleeping]="pet.sleeping === true"
        [reading]="pet.reading === true"
        [grumpy]="pet.grumpy === true"
        [standalone]="pet.standalone === true"
      ></svg>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsLobster {
  readonly props = input.required<Props<"mountLobster">>();

  protected readonly look = computed(() => createLobsterPetLook(lobsterPetSeed(this.props().seed)));
  protected readonly style = computed(() => `${lobsterLookStyle(this.look())};display:contents`);
}
