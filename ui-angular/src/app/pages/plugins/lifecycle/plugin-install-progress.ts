import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUnit } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PluginInstallProgress } from "@ui/pages/plugins/install-progress.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The steps of an installation and, when it stopped, why and what to do. */
@Component({
  selector: "app-plugin-install-progress",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="header">
      <strong>{{
        progress().failure?.title ??
          ((finished()
            ? "pluginsPage.installProgress.stopped"
            : "pluginsPage.installProgress.title"
          ) | t)
      }}</strong>
      <span class="duration" aria-hidden="true">{{ duration() }}</span>
    </div>
    @if (!canRetry() && progress().failure?.recovery; as recovery) {
      <p class="recovery">{{ recovery }}</p>
    }
    <ol>
      @for (activity of progress().activities; track activity.activityId) {
        <li [attr.data-status]="activity.status">
          <span class="mark" aria-hidden="true">
            @if (activity.status === "completed") {
              <svg [appIcon]="check"></svg>
            } @else if (activity.status === "failed") {
              !
            }
          </span>
          <span>{{
            "pluginsPage.installProgress." + activity.stage + "." + activity.status | t
          }}</span>
        </li>
      }
      @if (stoppedElsewhere()) {
        <li data-status="failed">
          <span class="mark" aria-hidden="true">!</span>
          <span>{{ "pluginsPage.installProgress.failure" | t }}</span>
        </li>
      }
    </ol>
    @if (progress().failure; as failure) {
      @if (showDetail()) {
        <p class="detail">{{ failure.detail }}</p>
      } @else {
        <details class="detail">
          <summary>{{ "pluginsPage.installProgress.details" | t }}</summary>
          <p>{{ failure.detail }}</p>
        </details>
      }
    }
  `,
  styleUrl: "./plugin-install-progress.css",
  // The first rule styles the popover around it.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-install-progress",
    role: "status",
    "[attr.aria-label]": "name()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginInstallProgressView {
  readonly progress = input.required<PluginInstallProgress>();
  readonly canRetry = input(false, { transform: flag });
  /** Shows the error itself instead of hiding it behind "Details". */
  readonly showDetail = input(false, { transform: flag });

  protected readonly check = iconFor("check");
  protected readonly name = computed(() => t("pluginsPage.installProgress.title"));
  protected readonly finished = computed(() => this.progress().finishedAt !== undefined);
  private readonly now = createVisibleTime(1_000, { active: () => !this.finished() });
  protected readonly duration = computed(() => {
    const { finishedAt, startedAt } = this.progress();
    const elapsed = (finishedAt ?? this.now()) - startedAt;
    return formatUnit({ value: Math.max(0, Math.floor(elapsed / 1_000)), unit: "second" });
  });
  protected readonly stoppedElsewhere = computed(
    () => this.finished() && !this.progress().activities.some(({ status }) => status === "failed"),
  );
}
