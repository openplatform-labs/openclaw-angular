import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillWorkshopDraft } from "@openclaw/gateway-protocol";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { canRunWorkshopMutation } from "@ui/pages/skill-workshop/access.ts";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { RelativeTime } from "../../../shared/ui/relative-time";
import { diffCounts } from "../state/instructions";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { usesLabel } from "../state/workshop-library";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopDraftActions } from "./draft-actions";
import { WorkshopTile } from "./workshop-tile";

registerEnglishCatalog(registerSkillWorkshopEnglish);

const content = lazyComponent(() => import("./draft-content").then((m) => m.WorkshopDraftContent));
let instances = 0;

/** A draft in the list. Open, it shows what would change. */
@Component({
  selector: "app-workshop-draft-row",
  imports: [
    Button,
    CdsTag,
    ChatImportBoundary,
    IconDirective,
    RelativeTime,
    SettingsEmpty,
    TranslatePipe,
    WorkshopDraftActions,
    WorkshopTile,
  ],
  template: `
    <div class="sw-row__head">
      <button
        type="button"
        class="sw-row__main"
        [attr.data-workshop-row]="'draft:' + draft().id"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? bodyId : null"
        (click)="toggle()"
      >
        <svg class="sw-row__chevron" [appIcon]="chevron"></svg>
        <app-workshop-tile />
        <span class="sw-row__text">
          <span class="sw-row__title">
            <span class="sw-row__name">{{ draft().skillName }}</span>
            <cds-tag size="sm" class="sw-tag" [type]="live() ? 'cool-gray' : 'blue'">{{
              (live() ? "skillWorkshop.drafts.update" : "skillWorkshop.drafts.newSkill") | t
            }}</cds-tag>
            @if (counts(); as counts) {
              <span class="sw-row__counts">
                <span class="sw-row__count--add">+{{ counts.add }}</span>
                <span class="sw-row__count--remove">−{{ counts.remove }}</span>
              </span>
            }
          </span>
          @if (draft().summary; as summary) {
            <span class="sw-row__desc">{{ summary }}</span>
          }
          <span class="sw-row__meta">
            @if (live(); as skill) {
              <span class="sw-row__meta-uses">{{ uses(skill.useCount) }}</span>
            }
            <app-relative-time class="sw-row__meta-when" [timestampMs]="draft().createdAtMs" />
          </span>
        </span>
      </button>
      @if (!open()) {
        <div class="sw-row__aside sw-row__aside--draft">
          <app-workshop-draft-actions [draft]="draft()" [live]="live() !== undefined" />
        </div>
      }
    </div>
    @if (open()) {
      <div class="sw-row__body" [id]="bodyId">
        <div
          class="sw-row__preview"
          role="group"
          tabindex="0"
          [attr.aria-label]="'skillWorkshop.drafts.preview' | t"
        >
          <app-chat-import-boundary inline [source]="content" [fallback]="loading" />
          <ng-template #loading>
            <app-settings-empty [message]="'skillWorkshop.viewer.loading' | t" />
          </ng-template>
        </div>
        <div class="sw-row__foot">
          @if (live() && canApply()) {
            <span class="sw-row__note">{{ "skillWorkshop.drafts.savedFirst" | t }}</span>
          }
          <button appButton type="button" kind="ghost" (click)="navigation.open()">
            {{ "skillWorkshop.drafts.open" | t }}
          </button>
          <app-workshop-draft-actions primary [draft]="draft()" [live]="live() !== undefined" />
        </div>
      </div>
    }
  `,
  styleUrls: ["../styles/row.css", "../styles/draft-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-row sw-row--draft", "[class.sw-row--open]": "open()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDraftRow {
  readonly draft = input.required<SkillWorkshopDraft>();
  readonly closed = input.required<boolean>();
  readonly toggled = output<boolean>();

  private readonly store = inject(SkillWorkshopStore);
  protected readonly navigation = inject(WorkshopNavigation);
  protected readonly bodyId = `sw-draft-${(instances += 1)}`;
  protected readonly chevron = iconFor("chevronRight");
  protected readonly content = content;
  protected readonly uses = usesLabel;

  private readonly selected = computed(
    () => this.store.viewer()?.target.draftId === this.draft().id,
  );
  protected readonly open = computed(() => this.selected() && !this.closed());
  /** The skill that the draft would change. */
  protected readonly live = computed(() =>
    this.store.snapshot()?.list.skills.find((skill) => skill.name === this.draft().skillName),
  );
  protected readonly canApply = computed(() =>
    canRunWorkshopMutation(this.store.access(), "skills.workshop.applyDraft"),
  );
  protected readonly counts = computed(() => {
    const viewer = this.store.viewer();
    if (!this.open() || viewer?.target.filePath !== "SKILL.md") {
      return null;
    }
    const { current, result } = viewer;
    const counts = result && current !== undefined ? diffCounts(current, result.content) : null;
    return counts && counts.add + counts.remove > 0 ? counts : null;
  });

  protected toggle(): void {
    const open = !this.open();
    this.toggled.emit(open);
    if (open && !this.selected()) {
      this.store.selectDraft(this.draft().id);
    }
  }
}
