import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { Button } from "../../../../shared/ui/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { TemplateReviewCardView } from "../../creator/views/review-card";
import { TemplateSteps } from "../../parts/template-steps";
import { createTemplateImportReview } from "../template-import-review";
import type { TemplateUpload } from "../template-upload";
import { TemplatePackageConsentView } from "./package-consent";

registerEnglishCatalog(registerTemplatesEnglish);

/** The contents of a reviewed archive, with what each package asks for on its own step. */
@Component({
  selector: "app-template-import-review",
  imports: [TemplatePackageConsentView, TemplateReviewCardView],
  template: `
    <app-template-review-card [card]="review.card" [byline]="review.byline()">
      <ng-container ngProjectAs="[data-review-consent]">
        @for (consent of review.consents(); track consent.actionId) {
          <app-template-package-consent [consent]="consent" />
        }
      </ng-container>
      <ng-content select="[data-import-actions]" ngProjectAs="[data-review-footer]" />
    </app-template-review-card>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateImportReviewView {
  readonly plan = input.required<TemplateAddReviewPlan>();
  readonly readPackagePreview = input.required<TemplateUpload["readPackagePreview"]>();
  protected readonly review = createTemplateImportReview({
    plan: () => this.plan(),
    readPackagePreview: (item) => this.readPackagePreview()(item),
  });
}

/** Reads, reviews and imports the archive that was chosen. */
@Component({
  selector: "app-template-import-dialog",
  imports: [
    Button,
    InlineAlert,
    ModalActions,
    ModalDialog,
    TemplateImportReviewView,
    TemplateSteps,
    TranslatePipe,
  ],
  templateUrl: "./import-dialog.html",
  styleUrl: "./import-dialog.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateImportDialog {
  readonly upload = input.required<TemplateUpload>();
  readonly chooseFile = input.required<() => void>();

  protected readonly importText = computed(() =>
    t(
      this.upload().importing()
        ? "templatesCatalog.importingArchive"
        : "templatesCatalog.importButton",
    ),
  );

  /** Only close() of the upload ends the dialog, because it also drops the archive. */
  protected cancel(event: Event): void {
    event.preventDefault();
    this.upload().close();
  }
}
