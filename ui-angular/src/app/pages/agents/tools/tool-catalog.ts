import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  untracked,
  viewChildren,
} from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createSettingsTargetId } from "../../../core/adapters/settings-target";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import type { AgentToolAccessView } from "./tool-access-view";
import { AgentToolGroup } from "./tool-group";

registerEnglishCatalog(registerSettingsEnglish);

/** Every tool the agent could have, in groups. Create a new one for another agent. */
@Component({
  selector: "app-agent-tool-catalog",
  imports: [AgentToolGroup, SettingsSection, SettingsSkeleton, TranslatePipe],
  template: `
    <app-settings-section [heading]="'agentTools.catalogTitle' | t">
      @if (access().catalog.pending()) {
        <app-settings-skeleton [label]="'agentTools.loadingCatalog' | t" />
      } @else {
        <div class="agents-panel-body agent-tools-grid">
          @for (section of access().sections(); track section.id) {
            <details
              appAgentToolGroup
              [access]="access()"
              [section]="section"
              [targetSetting]="targetSetting()"
            ></details>
          }
        </div>
      }
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .agent-tools-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      padding: var(--space-1) 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolCatalog {
  readonly access = input.required<AgentToolAccessView>();
  /** The tool in the address, by its anchor. It is opened as soon as its group is there. */
  readonly target = input("");

  protected readonly targetSetting = createSettingsTargetId();
  private readonly groups = viewChildren(AgentToolGroup);
  private readonly place = computed(
    () => {
      const target = this.target();
      const access = this.access();
      const section = target && !access.catalog.pending() ? this.sectionOf(target)?.id : undefined;
      return section === undefined ? null : { target, section };
    },
    { equal: (left, right) => left?.target === right?.target && left?.section === right?.section },
  );

  constructor() {
    afterRenderEffect(() => {
      const place = this.place();
      if (place) {
        untracked(() => this.reveal(place.target));
      }
    });
  }

  reveal(anchorId: string): void {
    const section = this.sectionOf(anchorId);
    this.groups()
      .find((group) => group.section().id === section?.id)
      ?.reveal(anchorId);
  }

  private sectionOf(anchorId: string) {
    return this.access()
      .sections()
      .find(({ tools }) => tools.some((tool) => tool.anchorId === anchorId));
  }
}
