import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ControlUiSettingId } from "@openclaw-src/shared/control-ui-settings/index.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { DevicesPageStore } from "../state/devices-page.store";
import type { BindingRow } from "../state/node-bindings";
import { PolicyFailure } from "./policy-failure";

registerEnglishCatalog(registerDevicesEnglish);

const ANY_NODE = "";
const USE_DEFAULT = "__default__";

const unbound = (row: BindingRow) => (row.agentId === null ? ANY_NODE : USE_DEFAULT);

/** On which device agents run their commands. */
@Component({
  selector: "app-node-bindings",
  imports: [
    CdsButton,
    PolicyFailure,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSelectRow,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    @let bindings = store.bindings();
    <app-settings-section
      [heading]="'devices.binding.execNodeBinding' | t"
      [description]="'devices.binding.execNodeBindingSubtitle' | t"
    >
      @if (store.configError(); as error) {
        <app-policy-failure
          [heading]="'devices.binding.loadFailed' | t"
          [message]="error"
          [busy]="store.configLoading()"
          (retry)="store.reloadConfig()"
        />
      } @else {
        @if (store.configFormMode() === "raw") {
          <app-settings-row
            info
            class="device-policy__action"
            [description]="'devices.binding.formModeHint' | t"
          />
        }
        @if (!store.configForm()) {
          @if (store.configLoading()) {
            <app-settings-skeleton rows="1" />
          } @else {
            <app-settings-row
              info
              class="device-policy__action"
              [description]="'devices.binding.loadConfigHint' | t"
            >
              <cds-button
                size="sm"
                kind="tertiary"
                data-policy-action="load-config"
                [disabled]="!store.connected()"
                (click)="store.reloadConfig()"
                >{{ "common.loadConfig" | t }}</cds-button
              >
            </app-settings-row>
          }
        } @else if (!bindings.supported && !bindings.bound) {
          @if (nodesPending()) {
            <app-settings-skeleton rows="1" />
          } @else {
            <app-settings-empty [message]="'devices.binding.noNodes' | t" />
          }
        } @else {
          @for (row of rows(); track row.agentId) {
            <app-settings-select-row
              [setting]="row.setting"
              [label]="row.title"
              [description]="row.description"
              [controlLabel]="
                (row.agentId === null ? 'devices.binding.node' : 'devices.binding.binding') | t
              "
              [options]="row.choices"
              [value]="row.value"
              [disabled]="!store.canBindNodes() || !row.selectable"
              (valueChange)="bind(row, $event)"
            />
          }
        }
      }
    </app-settings-section>
  `,
  styleUrl: "./styles/policy.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeBindings {
  protected readonly store = inject(DevicesPageStore);
  protected readonly nodesPending = computed(
    () => this.store.nodesLoading() && this.store.nodes().length === 0,
  );
  protected readonly rows = computed(() => {
    const { supported, rows } = this.store.bindings();
    const withoutNodes = !supported && !this.nodesPending();
    return rows.map((row) => ({
      ...row,
      setting: this.setting(row),
      description:
        row.agentId === null && withoutNodes
          ? `${row.description} ${t("devices.binding.noNodes")}`
          : row.description,
      value: row.selected ?? unbound(row),
      choices: row.options.map(({ nodeId, label, disabled }) => ({
        value: nodeId ?? unbound(row),
        label,
        disabled,
      })),
    }));
  });

  protected bind(row: BindingRow, value: string): void {
    this.store.bindNode(
      value === unbound(row) ? null : value.trim() || null,
      row.agentId ?? undefined,
    );
  }

  private setting(row: BindingRow): ControlUiSettingId {
    return row.agentId === null ? "tools.exec.node" : `devices.agentBinding.${row.agentId}`;
  }
}
