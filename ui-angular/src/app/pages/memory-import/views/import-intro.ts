import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { agentTreeOptions } from "../../../shared/identity/agent-options";
import { AgentSelect } from "../../../shared/identity/agent-select";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { MemoryImportStore } from "../state/memory-import.store";

/** Where the memory goes, and what happens to files that are there already. */
@Component({
  selector: "app-memory-import-intro",
  imports: [
    AgentSelect,
    RefreshButton,
    SettingsRow,
    SettingsSection,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [heading]="'memoryImport.title' | t"
      [description]="'memoryImport.subtitle' | t"
    >
      <app-refresh-button
        data-section-action
        [label]="'common.refresh' | t"
        [busy]="store.loading()"
        [disabled]="locked()"
        (refresh)="store.refresh()"
      />
      @if (choosesAgent()) {
        <app-settings-row class="memory-import__row" [label]="'memoryImport.agent' | t">
          <openclaw-agent-select
            name="memory-import-agent"
            [label]="'memoryImport.agent' | t"
            [options]="options()"
            [value]="store.agentId()"
            [placeholder]="'memoryImport.chooseAgent' | t"
            [disabled]="locked()"
            (valueChange)="store.selectAgent($event)"
          />
        </app-settings-row>
      }
      <app-settings-toggle-row
        [label]="'memoryImport.replaceExisting' | t"
        [description]="'memoryImport.replaceHint' | t"
        [checked]="store.replaceExisting()"
        [disabled]="locked()"
        (checkedChange)="store.setReplaceExisting($event)"
      />
    </app-settings-section>
  `,
  styles: `
    :host {
      display: block;
    }

    openclaw-agent-select {
      width: 220px;
      max-width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportIntro {
  protected readonly store = inject(MemoryImportStore);
  /** A plan on its way does not lock anything: another choice replaces it, and the focus stays. */
  protected readonly locked = computed(() => !this.store.connected() || this.store.busy());
  protected readonly choosesAgent = computed(() => {
    const { length } = this.store.agents();
    return length > 1 || (length === 1 && !this.store.agentId());
  });
  protected readonly options = computed(() => agentTreeOptions(this.store.roster()));
}
