import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { MarkdownView } from "../../../../shared/content-views/markdown-view";
import { RetryAction } from "../../../../shared/settings-kit/links";
import { SettingsSectionHeader } from "../../../../shared/settings-kit/settings-section";
import { PluginReadmeWell } from "../../../plugins/detail/readme-well";
import type { TemplatePersonality } from "../template-detail";

registerEnglishCatalog(registerTemplatesEnglish);

/** The beginning of SOUL.md, and all of it on request. Its author is unknown, so no remote images. */
@Component({
  selector: "app-template-personality",
  imports: [MarkdownView, PluginReadmeWell, RetryAction, SettingsSectionHeader, TranslatePipe],
  template: `
    <div class="templates-personality__label">
      <app-settings-section-header [heading]="'templatesCatalog.personality' | t" />
      <code class="templates-personality__file">{{ personality().name }}</code>
    </div>
    <app-plugin-readme-well alwaysExpandable (toggled)="personality().toggle($event)">
      @if (personality().markdown(); as markdown) {
        <app-markdown-view
          class="templates-personality__markdown"
          variant="document"
          [source]="markdown"
          [options]="{ remoteImages: false }"
        />
      } @else {
        <p class="templates-personality__text">{{ personality().excerpt }}</p>
        @if (personality().loading()) {
          <p class="templates-personality__status" role="status">{{ "common.loading" | t }}</p>
        }
        @if (personality().error(); as error) {
          <div class="templates-personality__status" role="alert">
            {{ error }}
            <app-retry-action
              [label]="'templatesCatalog.retry' | t"
              (retry)="personality().retry()"
            />
          </div>
        }
      }
    </app-plugin-readme-well>
  `,
  host: { class: "plugin-catalog-detail__readme-section templates-personality" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePersonalityView {
  readonly personality = input.required<TemplatePersonality>();
}
