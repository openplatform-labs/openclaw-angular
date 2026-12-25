import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import {
  formatGitHubItemReference,
  parseGitHubLinkTarget,
} from "@ui/components/github-link-target.ts";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { brandIcon, iconFor } from "../../../shared/ui/icons";

@Component({
  selector: "app-link-item-card-error",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="link-reader-hovercard__error-header">
      <span class="link-reader-hovercard__error-source">
        @if (item()) {
          <svg [appIcon]="githubIcon"></svg>
        }
        <span>{{ source() }}</span>
      </span>
      <a
        class="link-reader-hovercard__error-open"
        [href]="target().href"
        [target]="linkTarget"
        [rel]="linkRel"
      >
        {{ "linkReader.openExternal" | t: { provider: target().reader.label } }}
        <span aria-hidden="true"><svg [appIcon]="externalIcon"></svg></span>
      </a>
    </div>
    <div class="link-reader-hovercard__error-body">
      <div class="link-reader-hovercard__title">{{ "linkReader.previewUnavailable" | t }}</div>
      <p class="link-reader-hovercard__error" role="status">{{ message() }}</p>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemCardError {
  readonly target = input.required<LinkReaderTarget>();
  readonly message = input.required<string>();

  protected readonly linkTarget = EXTERNAL_LINK_TARGET;
  protected readonly linkRel = buildExternalLinkRel();
  protected readonly githubIcon = brandIcon("github");
  protected readonly externalIcon = iconFor("externalLink");
  protected readonly item = computed(() => parseGitHubLinkTarget(this.target().href));
  protected readonly source = computed(() => {
    const item = this.item();
    return item
      ? t(item.kind === "pull" ? "linkReader.previewPullRequest" : "linkReader.previewIssue", {
          reference: formatGitHubItemReference(item),
        })
      : this.target().reader.label;
  });
}
