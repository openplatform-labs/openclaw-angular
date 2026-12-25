import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerAboutEnglish } from "@ui/i18n/locales/en-about.ts";
import { formatDateTimeMs } from "@ui/lib/reactive/format.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SettingsRow } from "../../shared/settings-kit/settings-row";
import { CopyButton } from "../../shared/ui/copy-button";

registerEnglishCatalog(registerAboutEnglish);

export type AboutBuild = {
  readonly version: string | null;
  readonly commit: string | null;
  readonly builtAt: string | null;
  readonly branch?: string | null;
  readonly dirty?: boolean | null;
};

const SHORT_COMMIT_LENGTH = 7;

const BUILT_AT_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
};

/** What is known about one build, and a button that copies it for a report. */
@Component({
  selector: "app-about-build-row",
  imports: [CopyButton, SettingsRow, TranslatePipe],
  template: `
    @let shown = build();
    <app-settings-row class="about-build" info [label]="heading()">
      <dl data-row-description class="about-build__facts" [attr.aria-label]="label()">
        <div class="about-build__fact about-build__fact--version">
          <dt class="sr-only">{{ "aboutPage.version" | t }}</dt>
          <dd>
            @if (shown.version; as version) {
              <code dir="ltr" [title]="version">{{ version }}</code>
            } @else {
              {{ "aboutPage.unavailable" | t }}
            }
          </dd>
        </div>
        @if (shown.commit; as commit) {
          <div class="about-build__fact">
            <dt class="sr-only">{{ "aboutPage.commit" | t }}</dt>
            <dd>
              <code dir="ltr" [title]="commit">{{ commit.slice(0, shortLength) }}</code>
            </dd>
          </div>
        }
        @if (shown.branch; as branch) {
          <div class="about-build__fact">
            <dt class="sr-only">{{ "aboutPage.branch" | t }}</dt>
            <dd>
              <code dir="ltr" [title]="branch"
                >{{ branch }}{{ shown.dirty === true ? "*" : "" }}</code
              >
            </dd>
          </div>
        }
        @if (builtAt(); as builtAt) {
          <div class="about-build__fact">
            <dt class="sr-only">{{ "aboutPage.built" | t }}</dt>
            <dd>
              <time dir="auto" [attr.datetime]="shown.builtAt" [title]="shown.builtAt">{{
                builtAt
              }}</time>
            </dd>
          </div>
        }
      </dl>
      @if (report(); as report) {
        <app-copy-button bare [text]="report" [label]="copyKey() | t" />
      }
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutBuildRow {
  readonly heading = input.required<string>();
  /** Names the list of facts for screen readers. */
  readonly label = input.required<string>();
  readonly build = input.required<AboutBuild>();

  protected readonly shortLength = SHORT_COMMIT_LENGTH;
  protected readonly builtAt = computed(() =>
    formatDateTimeMs(Date.parse(this.build().builtAt ?? ""), BUILT_AT_FORMAT, ""),
  );
  protected readonly report = computed(() => {
    const { version, commit } = this.build();
    return version && commit ? `${version} (${commit})` : version || commit;
  });
  protected readonly copyKey = computed(() => {
    const { version, commit } = this.build();
    if (version && commit) return "aboutPage.copyBuild";
    return version ? "aboutPage.copyVersion" : "aboutPage.copyAvailableCommit";
  });
}
