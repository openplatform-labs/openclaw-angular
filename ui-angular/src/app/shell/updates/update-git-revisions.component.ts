import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from "@angular/core";
import type { UpdateAvailable, UpdateScheduleState } from "@ui/api/types.ts";
import { getUpdateGitRevisions } from "@ui/app/update-schedule-projection.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";

registerEnglishCatalog(registerUpdateActionsEnglish);

/** The installed and the offered Git revision. Shows nothing for other installations. */
@Component({
  selector: "openclaw-update-git-revisions",
  imports: [TranslatePipe],
  template: `
    @if (revisions(); as revisions) {
      <div class="update-git-revisions">
        <span class="update-git-revisions__range" dir="ltr">
          @if (revisions.currentSha; as sha) {
            <code [title]="sha">{{ sha.slice(0, 8) }}</code>
            <span aria-hidden="true">→</span>
          }
          <code [title]="revisions.targetSha">{{ revisions.targetSha.slice(0, 8) }}</code>
        </span>
        @if (revisions.compareUrl; as url) {
          <a #compare [href]="url" target="_blank" rel="noopener noreferrer"
            >{{ "updates.target.viewChanges" | t }} <span aria-hidden="true">↗</span></a
          >
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .update-git-revisions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 16px;
      color: var(--muted);
      font-family: var(--font-body);
      font-size: 12px;
      line-height: 1.5;
      white-space: normal;
    }

    .update-git-revisions__range {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-family: var(--mono);
      white-space: nowrap;
    }

    code {
      font-family: inherit;
    }

    a {
      color: var(--link);
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateGitRevisions {
  readonly schedule = input.required<UpdateScheduleState | null | undefined>();
  readonly updateAvailable = input.required<UpdateAvailable | null | undefined>();

  protected readonly revisions = computed(() =>
    getUpdateGitRevisions(this.schedule(), this.updateAvailable()),
  );
  private readonly compare = viewChild<ElementRef<HTMLAnchorElement>>("compare");
  /** For an owner that moves the focus between its parts, as the sidebar card does. */
  readonly compareLink = computed(() => this.compare()?.nativeElement);
}
