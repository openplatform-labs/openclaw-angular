import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillWorkshopChange } from "@openclaw/gateway-protocol";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { RelativeTime } from "../../../shared/ui/relative-time";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { changeLabel, groupHistory } from "../state/workshop-library";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopTile } from "./workshop-tile";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The last change of each skill, by day. */
@Component({
  selector: "app-workshop-history-list",
  imports: [RelativeTime, SettingsEmpty, TranslatePipe, WorkshopTile],
  template: `
    @for (group of groups(); track group.key) {
      <section class="sw-group">
        <h3 class="sw-group__title">{{ "skillWorkshop.history." + group.key | t }}</h3>
        <div class="sw-list__rows sw-queue">
          @for (change of group.changes; track change.id) {
            <div class="sw-row sw-row--history">
              <button
                type="button"
                class="sw-row__main"
                [attr.data-workshop-row]="'history:' + change.skillName"
                (click)="open(change)"
              >
                <app-workshop-tile />
                <span class="sw-row__text">
                  <span class="sw-row__name">{{ change.skillName }}</span>
                  <span class="sw-row__change">
                    <span>{{ label(change) }}</span>
                    @if (change.summary) {
                      <span class="sw-row__change-why">{{ change.summary }}</span>
                    }
                  </span>
                </span>
                <app-relative-time class="sw-row__when" [timestampMs]="change.createdAtMs" />
              </button>
            </div>
          }
        </div>
      </section>
    } @empty {
      <div class="sw-list__rows sw-queue">
        <app-settings-empty [message]="'skillWorkshop.changes.empty' | t" />
      </div>
    }
  `,
  styleUrls: ["../styles/row.css", "../styles/history-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-history-list" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopHistoryList {
  readonly changes = input.required<readonly SkillWorkshopChange[]>();

  private readonly store = inject(SkillWorkshopStore);
  private readonly navigation = inject(WorkshopNavigation);

  protected readonly label = changeLabel;
  protected readonly groups = computed(() => groupHistory(this.changes()));

  protected open({ skillName }: SkillWorkshopChange): void {
    this.store.selectSkill(skillName);
    this.store.setTab("history");
    this.navigation.open();
  }
}
