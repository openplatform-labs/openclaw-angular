import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { RelativeTime } from "../../../shared/ui/relative-time";
import { PluginDetailShell } from "../../plugins/detail/detail-shell";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { usesLabel } from "../state/workshop-library";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopDraftActions } from "./draft-actions";
import { WorkshopDraftContent } from "./draft-content";
import { WorkshopLoadErrors } from "./load-errors";
import { WorkshopTile } from "./workshop-tile";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The page of a draft: every file of it, and the way to the next one. */
@Component({
  selector: "app-workshop-draft-detail",
  imports: [
    IconButton,
    PluginDetailShell,
    RelativeTime,
    TranslatePipe,
    WorkshopDraftActions,
    WorkshopDraftContent,
    WorkshopLoadErrors,
    WorkshopTile,
  ],
  template: `
    @if (draft(); as draft) {
      <app-plugin-detail-shell
        headingId="sw-detail"
        [name]="draft.skillName"
        [summary]="draft.summary"
        [backHref]="listHref"
        [backLabel]="'tabs.skillWorkshop' | t"
        [registerHeading]="navigation.focusHeading"
        (back)="navigation.close()"
      >
        <app-workshop-tile data-detail-icon page />
        <span data-detail-identity class="sw-byline">{{
          (skill() ? "skillWorkshop.drafts.updatesSkill" : "skillWorkshop.drafts.createsSkill") | t
        }}</span>
        <app-workshop-draft-actions
          data-detail-action
          primary
          size="md"
          [draft]="draft"
          [live]="skill() !== undefined"
        />
        <app-workshop-load-errors />
        <div class="sw-notice">
          {{ "skillWorkshop.drafts.chatHint" | t: { skill: draft.skillName } }}
        </div>
        <div class="sw-section">
          @if (files().length > 1) {
            <div
              class="sw-file-chips"
              role="group"
              [attr.aria-label]="'skillWorkshop.drafts.filesLabel' | t"
            >
              @for (file of files(); track file) {
                <button
                  type="button"
                  class="sw-file-chip"
                  [attr.title]="file"
                  [attr.aria-current]="file === store.viewer()?.target?.filePath ? 'true' : null"
                  (click)="open(file)"
                >
                  <bdi>{{ file }}</bdi>
                </button>
              }
            </div>
          }
          <app-workshop-draft-content />
          @if (queue().length > 1) {
            <nav class="sw-pager" [attr.aria-label]="'skillWorkshop.skills.drafts' | t">
              <button
                appIconButton
                [icon]="icons.previous"
                [label]="'common.previous' | t"
                [attr.aria-disabled]="position() <= 0 ? 'true' : null"
                (click)="step(-1)"
              ></button>
              <span class="sw-pager__count" aria-live="polite">{{
                "skillWorkshop.drafts.position"
                  | t: { current: "" + (position() + 1), total: "" + queue().length }
              }}</span>
              <button
                appIconButton
                [icon]="icons.next"
                [label]="'common.next' | t"
                [attr.aria-disabled]="position() >= queue().length - 1 ? 'true' : null"
                (click)="step(1)"
              ></button>
            </nav>
          }
        </div>
        <dl
          data-detail-sidebar
          class="plugin-metadata__facts plugin-metadata__facts--rail sw-facts"
        >
          <div>
            <dt>{{ "skillWorkshop.drafts.proposedLabel" | t }}</dt>
            <dd><app-relative-time [timestampMs]="draft.createdAtMs" /></dd>
          </div>
          @if (skill(); as skill) {
            <div>
              <dt>{{ "skillWorkshop.drafts.diffLive" | t }}</dt>
              <dd>{{ uses(skill.useCount) }}</dd>
            </div>
          }
          @if (files().length > 0) {
            <div>
              <dt>{{ "skillWorkshop.drafts.filesLabel" | t }}</dt>
              <dd>{{ files().length }}</dd>
            </div>
          }
        </dl>
      </app-plugin-detail-shell>
    }
  `,
  styleUrls: ["../../plugins/detail/styles/metadata.css", "../styles/detail.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-detail sw-detail--draft" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDraftDetail {
  protected readonly store = inject(SkillWorkshopStore);
  protected readonly navigation = inject(WorkshopNavigation);
  protected readonly listHref = pathForRoute("skill-workshop", this.store.context.basePath);
  protected readonly icons = { previous: iconFor("chevronLeft"), next: iconFor("chevronRight") };
  protected readonly uses = usesLabel;

  /** The newest first, as in the list. */
  protected readonly queue = computed(() =>
    (this.store.snapshot()?.list.drafts ?? []).toReversed(),
  );
  protected readonly position = computed(() => {
    const id = this.store.viewer()?.target.draftId;
    return this.queue().findIndex((draft) => draft.id === id);
  });
  protected readonly draft = computed(() => this.queue()[this.position()]);
  /** The skill that the draft would change. */
  protected readonly skill = computed(() =>
    this.store.snapshot()?.list.skills.find((skill) => skill.name === this.draft()?.skillName),
  );
  protected readonly files = this.store.openFiles;

  protected open(filePath: string): void {
    const target = this.store.viewer()?.target;
    if (target) {
      void this.store.open({ ...target, filePath });
    }
  }

  protected step(offset: number): void {
    const next = this.queue()[this.position() + offset];
    if (next) {
      this.store.selectDraft(next.id);
    }
  }
}
