import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ControlUiSettingId } from "@openclaw-src/shared/control-ui-settings/index.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import type { AgentToolAccessView } from "./tool-access-view";

registerEnglishCatalog(registerSettingsEnglish);

/** On which SSH machines the agent may run commands. */
@Component({
  selector: "app-agent-tool-machines",
  imports: [
    SettingsRow,
    SettingsSection,
    SettingsSegmentedButtons,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    @let machines = access().machines;
    <app-settings-section [heading]="'agentTools.sshMachines' | t">
      <app-settings-row
        setting="agent.tools.ssh"
        stacked="narrow"
        [label]="'agentTools.sshAccess' | t"
        [description]="machines.hint()"
      >
        <app-settings-segmented-buttons
          [label]="'agentTools.sshAccess' | t"
          [options]="modes()"
          [value]="machines.restricted() ? 'selected' : 'all'"
          [disabled]="locked()"
          [saving]="access().saving()"
          (valueChange)="machines.restrict($event === 'selected')"
        />
      </app-settings-row>
      @for (machine of machines.rows(); track machine.name) {
        <app-settings-toggle-row
          [setting]="settingId(machine.name)"
          [switchLabel]="machine.name"
          [description]="machine.removed ? ('agentTools.sshRemoved' | t) : null"
          [checked]="machine.allowed"
          [disabled]="locked()"
          [accept]="settled"
          (checkedChange)="machines.toggle(machine.name, $event)"
        >
          <bdi data-row-label translate="no">{{ machine.name }}</bdi>
        </app-settings-toggle-row>
      }
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolMachines {
  readonly access = input.required<AgentToolAccessView>();

  protected readonly modes = computed(() => [
    { value: "all" as const, label: t("agentTools.sshAll") },
    { value: "selected" as const, label: t("agentTools.sshSelected") },
  ]);

  protected readonly locked = computed(
    () => !this.access().machines.editable() && !this.access().saving(),
  );
  /** While a change is being stored, the switches keep the focus but refuse another one. */
  protected readonly settled = (): boolean => !this.access().saving();

  protected settingId(name: string): ControlUiSettingId {
    return `agent.tools.ssh.${encodeURIComponent(name)}`;
  }
}
