import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { TemplateArtwork } from "../../../../shared/content-views/template-artwork-view";
import { Button } from "../../../../shared/ui/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import type { TemplatePublishCard } from "../creator-review";

registerEnglishCatalog(registerTemplateCreatorEnglish);

/** A template draft in the chat: how far its publication is, and what to do next. */
@Component({
  selector: "app-template-publish-card",
  imports: [Button, InlineAlert, TemplateArtwork, TranslatePipe],
  template: `
    <header>
      <span class="art" aria-hidden="true"><app-template-artwork [source]="card().iconUrl" /></span>
      <div>
        <h2>{{ card().name }}</h2>
        @if (card().byline; as byline) {
          <p>{{ byline }}</p>
        }
      </div>
      <span class="status" role="status" [attr.data-state]="card().status">{{
        card().statusLabel
      }}</span>
    </header>
    @if (card().description; as description) {
      <p class="template-summary">{{ description }}</p>
    }
    @if (card().hint; as hint) {
      <p class="hint" role="status">{{ hint }}</p>
    }
    @if (card().skippedFiles; as skipped) {
      <p class="template-summary">{{ skipped }}</p>
    }
    @if (card().error; as error) {
      <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
    }
    @if (card().action; as action) {
      <footer>
        @switch (action.kind) {
          @case ("publish") {
            <button
              appButton
              type="button"
              kind="tertiary"
              aria-haspopup="dialog"
              (click)="action.openPreview()"
            >
              {{ "templatesDraft.preview" | t }}
            </button>
            <button appButton type="button" (click)="action.publish()">
              {{ "templatesDraft.publish" | t }}
            </button>
          }
          @case ("busy") {
            <button appButton type="button" busy [attr.aria-label]="action.label">
              {{ action.label }}
            </button>
          }
          @case ("submission") {
            <a appButton target="_blank" rel="noopener noreferrer" [href]="action.href">{{
              "templatesDraft.viewSubmission" | t
            }}</a>
          }
          @case ("copy-link") {
            <button appButton type="button" (click)="copy($event, action.url, label)">
              <span #label>{{ "templatesDraft.copyLink" | t }}</span>
            </button>
          }
          @case ("check") {
            <button appButton type="button" (click)="action.run()">
              {{ "templatesDraft.checkStatus" | t }}
            </button>
          }
          @case ("retry") {
            <button appButton type="button" (click)="action.run()">{{ action.label }}</button>
          }
        }
      </footer>
    }
  `,
  styleUrl: "./publish-card.css",
  host: {
    class: "template-publish-card",
    role: "region",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePublishCardView {
  readonly card = input.required<TemplatePublishCard>();
  protected readonly label = computed(() => t("templatesDraft.publishTitle"));

  protected copy(event: MouseEvent, url: string, label: HTMLElement): void {
    void handleCopyButton(event, url, t("templatesDraft.copyLink"), { label });
  }
}
