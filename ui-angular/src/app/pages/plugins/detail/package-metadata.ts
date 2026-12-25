import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { formatDateMs } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { formatCompactCount } from "../state/presentation";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PackageSecurity = { verdict?: string; auditUrl?: string };

const VERDICTS = [
  { tone: "pass", bars: 3, pattern: /^(?:clean|pass|safe|benign|cleared)$/iu },
  { tone: "warning", bars: 2, pattern: /^(?:suspicious|warning|review)$/iu },
  { tone: "danger", bars: 1, pattern: /^(?:blocked|danger|fail|malicious)$/iu },
] as const;

function securityVerdict(status: string) {
  const { tone, bars } = VERDICTS.find(({ pattern }) => pattern.test(status)) ?? {
    tone: "unknown",
    bars: 0,
  };
  const text =
    tone === "pass"
      ? t("pluginsPage.auditClean")
      : tone === "warning"
        ? t("pluginsPage.auditReview")
        : status;
  return { tone, bars, text };
}

const formatDate = (value: number | undefined) =>
  value === undefined ? undefined : formatDateMs(value, { dateStyle: "medium" });

/**
 * The facts about a package beside its page: security audit, version, dates, downloads and
 * categories. While `loading`, facts that are not known yet keep their place. More facts go
 * between the tags as `<div><dt>…</dt><dd>…</dd></div>`.
 */
@Component({
  selector: "app-package-metadata",
  imports: [CdsTag, IconButton, IconDirective, Tooltip, TranslatePipe],
  template: `
    @if (loading()) {
      <span class="sr-only" role="status">{{ "pluginsPage.detailLoading" | t }}</span>
    }
    <dl class="plugin-metadata__facts plugin-metadata__facts--rail">
      @if (audit(); as audit) {
        <div
          class="plugin-catalog-detail__security"
          [class]="'plugin-catalog-detail__security--' + audit.tone"
        >
          <dt>
            {{ "pluginsPage.detailSecurity" | t }}
            <button
              appIconButton
              [size]="28"
              [icon]="icons.info"
              [label]="'pluginsPage.detailSecurityInfo' | t"
              [tooltip]="false"
              [appTooltip]="'pluginsPage.detailSecurityInfo' | t"
              [appTooltipOptions]="{ openOnClick: true, describe: false }"
            ></button>
          </dt>
          <dd>
            <span class="plugin-catalog-detail__security-score">
              <span class="plugin-catalog-detail__security-verdict">{{ audit.text }}</span>
              <span class="plugin-catalog-detail__security-bars" aria-hidden="true">
                @for (bar of [0, 1, 2]; track bar) {
                  <span [class.is-filled]="bar < audit.bars"></span>
                }
              </span>
            </span>
            @if (audit.url) {
              <a
                class="plugin-metadata__audit-link"
                [href]="audit.url"
                [target]="target"
                [rel]="rel"
                [attr.aria-label]="'pluginsPage.detailSecurityAudit' | t"
                [attr.title]="'pluginsPage.detailSecurityAudit' | t"
              >
                <span>{{ "pluginsPage.detailSecurityAuditLink" | t }}</span>
                <svg [appIcon]="icons.external"></svg>
              </a>
            }
          </dd>
        </div>
      }
      @for (fact of facts(); track fact.label) {
        <div>
          <dt>{{ fact.label | t }}</dt>
          <dd>
            @if (fact.value === undefined) {
              <span class="plugin-metadata__placeholder skeleton" aria-hidden="true"></span>
            } @else {
              {{ fact.value }}
            }
          </dd>
        </div>
      }
      @if (categories().length) {
        <div class="plugin-metadata__section">
          <dt>{{ "pluginsPage.detailCategories" | t }}</dt>
          <dd class="plugin-metadata__categories">
            @for (category of categories(); track category) {
              <cds-tag size="md" type="gray">{{ category }}</cds-tag>
            }
          </dd>
        </div>
      }
      <ng-content />
    </dl>
  `,
  styleUrl: "./styles/metadata.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-metadata" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PackageMetadata {
  readonly loading = input(false, { transform: flag });
  readonly security = input<PackageSecurity>();
  readonly version = input<string>();
  /** The version is the one on this gateway. */
  readonly installed = input(false, { transform: flag });
  readonly updatedAt = input<number>();
  readonly createdAt = input<number>();
  readonly downloads = input<number>();
  readonly categories = input([], {
    transform: (value: readonly string[] | undefined) => value ?? [],
  });

  protected readonly icons = { info: iconFor("info"), external: iconFor("arrowUpRight") };
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
  protected readonly audit = computed(() => {
    const security = this.security();
    return security
      ? { ...securityVerdict(security.verdict ?? "unknown"), url: security.auditUrl }
      : null;
  });
  protected readonly facts = computed(() => {
    const downloads = this.downloads();
    return [
      {
        label: this.installed() ? "pluginsPage.detailInstalledVersion" : "pluginsPage.version",
        value: this.version(),
      },
      { label: "pluginsPage.detailUpdated", value: formatDate(this.updatedAt()) },
      { label: "pluginsPage.detailPublished", value: formatDate(this.createdAt()) },
      {
        label: "pluginsPage.catalogDownloadsColumn",
        value: downloads === undefined ? undefined : formatCompactCount(downloads),
      },
    ].filter(({ value }) => this.loading() || value !== undefined);
  });
}
