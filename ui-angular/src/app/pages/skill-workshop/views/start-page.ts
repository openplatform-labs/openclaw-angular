import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { WorkshopSnapshot } from "@ui/pages/skill-workshop/api.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { AgentScopeControl } from "../../../shared/identity/agent-scope-control";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import {
  workshopHistory,
  workshopLibrary,
  type WorkshopStartView,
} from "../state/workshop-library";
import { WorkshopDrafts } from "./drafts-list";
import { WorkshopHistoryList } from "./history-list";
import { WorkshopSkills } from "./skills-list";
import { WorkshopEmpty } from "./workshop-empty";

registerEnglishCatalog(registerSkillWorkshopEnglish);

const LABELS = {
  drafts: "skillWorkshop.skills.drafts",
  history: "skillWorkshop.tabs.history",
  skills: "skillWorkshop.skills.title",
} as const satisfies Record<WorkshopStartView, string>;

/** The drafts that wait for a decision, what changed last, and the learned skills. */
@Component({
  selector: "app-workshop-start-page",
  imports: [
    AgentScopeControl,
    SettingsSegmentedButtons,
    TranslatePipe,
    WorkshopDrafts,
    WorkshopEmpty,
    WorkshopHistoryList,
    WorkshopSkills,
  ],
  template: `
    <section class="sw-library" [attr.aria-label]="'skillWorkshop.views.aria' | t">
      @if (!empty() || store.allAgentsScope()) {
        <div class="sw-library__bar sw-views-bar">
          @if (!empty()) {
            <app-settings-segmented-buttons
              class="sw-views"
              [label]="'skillWorkshop.views.aria' | t"
              [options]="views()"
              [value]="store.startView()"
              (valueChange)="store.setStartView($event)"
            />
          }
          @if (store.allAgentsScope()) {
            <openclaw-agent-scope-control
              [agents]="store.agents()"
              [selection]="store.context.agentSelection"
              [selectedId]="store.agentId()"
              [allowAll]="false"
            />
          }
        </div>
      }
      @if (empty()) {
        <app-workshop-empty [message]="'skillWorkshop.skills.empty' | t" />
      } @else {
        @switch (store.startView()) {
          @case ("drafts") {
            <app-workshop-drafts [drafts]="drafts()" />
          }
          @case ("history") {
            <app-workshop-history-list [changes]="history()" />
          }
          @case ("skills") {
            <app-workshop-skills [library]="library()" />
          }
        }
      }
    </section>
  `,
  styles: `
    /* From ui/src/styles/skill-workshop.css. */
    :host {
      display: block;
      min-width: 0;
    }

    .sw-library {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }

    .sw-library__bar {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }

    openclaw-agent-scope-control {
      margin-inline-start: auto;
    }

    @media (max-width: 640px) {
      .sw-views {
        flex: 1 1 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopStartPage {
  readonly snapshot = input.required<WorkshopSnapshot>();

  protected readonly store = inject(SkillWorkshopStore);

  protected readonly library = computed(() =>
    workshopLibrary(this.snapshot(), this.store.sort(), this.store.move()),
  );
  /** The newest first. */
  protected readonly drafts = computed(() => (this.snapshot().list.drafts ?? []).toReversed());
  protected readonly history = computed(() => workshopHistory(this.snapshot()));
  protected readonly empty = computed(
    () =>
      this.library().active.length === 0 &&
      this.library().archived.length === 0 &&
      this.drafts().length === 0 &&
      this.history().length === 0 &&
      this.store.startView() !== "drafts",
  );
  protected readonly views = computed(() => {
    const counts = {
      drafts: this.drafts().length,
      history: null,
      skills: this.library().active.length,
    };
    const views: WorkshopStartView[] = this.store.draftsShown()
      ? ["drafts", "history", "skills"]
      : ["history", "skills"];
    return views.map((value) => ({ value, label: t(LABELS[value]), count: counts[value] }));
  });
}
