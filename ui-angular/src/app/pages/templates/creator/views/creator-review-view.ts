import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { TemplateCreator } from "@ui/pages/templates/creator-publication.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { createTemplateCreatorReview } from "../creator-review";
import { createTemplateReviewCard } from "../template-review-card";
import { TemplatePublishCardView } from "./publish-card";
import { TemplateReviewCardView } from "./review-card";
import { TemplateSignInCardView } from "./sign-in-card";

registerEnglishCatalog(registerTemplateCreatorEnglish);

type Preview = NonNullable<ReturnType<ReturnType<typeof createTemplateCreatorReview>["preview"]>>;

/** What will be published, in a dialog. It closes when the draft changes. */
@Component({
  selector: "app-template-publish-preview",
  imports: [CdsButton, ModalActions, ModalDialog, TemplateReviewCardView, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      width="620px"
      [label]="'templatesDraft.previewTitle' | t"
      (modalCancel)="preview().close()"
    >
      <app-template-review-card
        [card]="card"
        [byline]="preview().byline"
        [statusLabel]="preview().statusLabel"
      >
        <openclaw-modal-actions data-review-footer>
          <cds-button size="sm" kind="secondary" (click)="preview().close()">{{
            "common.close" | t
          }}</cds-button>
          <cds-button size="sm" (click)="preview().publish()">{{
            "templatesDraft.publish" | t
          }}</cds-button>
        </openclaw-modal-actions>
      </app-template-review-card>
    </openclaw-modal-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePublishPreviewView {
  readonly preview = input.required<Preview>();
  protected readonly card = createTemplateReviewCard({
    review: computed(() => this.preview().review),
    readPackagePreview: (item) => this.preview().readPackagePreview(item),
  });
}

/** Sign-in, review and publication of a template draft. */
@Component({
  selector: "app-template-creator-review-view",
  imports: [
    CdsButton,
    InlineAlert,
    TemplatePublishCardView,
    TemplatePublishPreviewView,
    TemplateSignInCardView,
  ],
  template: `
    @if (review.signIn(); as signIn) {
      <app-template-sign-in-card [signIn]="signIn" />
    } @else if (review.card(); as card) {
      <app-template-publish-card [card]="card" />
    } @else if (review.failure(); as failure) {
      <app-inline-alert tone="danger" [heading]="failure.title">
        {{ failure.message }}
        <cds-button data-alert-action size="sm" kind="tertiary" (click)="failure.retry()">{{
          failure.retryLabel
        }}</cds-button>
      </app-inline-alert>
    }
    @if (review.preview(); as preview) {
      <app-template-publish-preview [preview]="preview" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateCreatorReviewView {
  readonly flow = input.required<TemplateCreator>();
  protected readonly review = createTemplateCreatorReview(() => this.flow());
}
