import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { TemplateRow } from "../../parts/template-row";
import { TemplateSteps } from "../../parts/template-steps";
import type { TemplateReviewCard } from "../template-review-card";
import { TemplateItemDetailsView } from "./item-details";

registerEnglishCatalog(registerTemplateCreatorEnglish);

/**
 * What a draft or an archive contains, in steps:
 *
 *     <app-template-review-card [card]="card" [byline]="byline()">
 *       <app-template-package-consent data-review-consent … />
 *       <openclaw-modal-actions data-review-footer>…</openclaw-modal-actions>
 *     </app-template-review-card>
 *
 * `[data-review-consent]` shows with the details of one item.
 */
@Component({
  selector: "app-template-review-card",
  imports: [IconDirective, TemplateItemDetailsView, TemplateRow, TemplateSteps, TranslatePipe],
  template: `
    @let overview = card().overview();
    <app-template-steps
      class="template-creator"
      [label]="'templatesDraft.reviewTitle' | t"
      [title]="card().title()"
      [navigation]="card().navigation()"
      [backLabel]="card().backLabel()"
      [iconUrl]="overview?.iconUrl"
      (back)="card().back()"
    >
      @if (overview && statusLabel()) {
        <span data-steps-status class="template-creator__status">{{ statusLabel() }}</span>
      }
      @if (overview && byline()) {
        <p data-steps-intro class="template-creator__byline">{{ byline() }}</p>
      }
      @if (overview) {
        <p data-steps-intro class="template-creator__description">{{ overview.description }}</p>
      }
      @if (overview) {
        <div class="template-creator__contents">
          @for (section of overview.sections; track section.kind) {
            <button
              appTemplateRow
              look="overview"
              [icon]="section.icon"
              [label]="section.title"
              [note]="section.names"
              [count]="section.count"
              (click)="section.open()"
            ></button>
          }
        </div>
      }
      @if (card().contents(); as contents) {
        <div class="template-creator__category">
          <span class="template-creator__category-icon" aria-hidden="true">
            <svg [appIcon]="categoryIcon()"></svg>
          </span>
          <p class="template-creator__hint">{{ contents.hint }}</p>
          <div class="template-creator__entries">
            @for (row of contents.rows; track row.id) {
              <button
                appTemplateRow
                look="card"
                [attr.aria-label]="row.label"
                [icon]="row.icon"
                [label]="row.label"
                [note]="row.summary"
                (click)="row.open()"
              ></button>
            }
            @if (contents.viewAll; as viewAll) {
              <button
                appTemplateRow
                look="card"
                icon="folder"
                [label]="'templatesDraft.viewAll' | t"
                (click)="viewAll()"
              ></button>
            }
          </div>
        </div>
      }
      @if (card().details(); as details) {
        <div class="template-creator__preview">
          <app-template-item-details [details]="details" (retry)="card().retryDetails()" />
          <ng-content select="[data-review-consent]" />
        </div>
      }
      <ng-content select="[data-review-footer]" ngProjectAs="[data-steps-footer]" />
    </app-template-steps>
  `,
  styleUrl: "./review-card.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateReviewCardView {
  readonly card = input.required<TemplateReviewCard>();
  readonly byline = input<string | null>();
  readonly statusLabel = input<string>();

  protected readonly categoryIcon = computed(() => {
    const contents = this.card().contents();
    return iconFor(contents?.icon ?? "folder");
  });
}
