import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginConsentEnglish } from "@ui/i18n/locales/en-plugin-consent.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatDateMs } from "@ui/lib/format.ts";
import type { PluginCatalogItem, PluginInstallRequest } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DocsLink } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { PluginRowMessage } from "../state/plugin-row-message";

registerEnglishCatalog(registerPluginManagementEnglish);
registerEnglishCatalog(registerPluginConsentEnglish);

/**
 * What an action on a plugin answered. The findings of an installation policy come with a button
 * that installs anyway, when the owner allows it. More details go between the tags.
 */
@Component({
  selector: "app-plugin-row-message",
  imports: [CdsButton, DocsLink, InlineAlert, TranslatePipe],
  template: `
    @if (message(); as message) {
      <app-inline-alert
        class="plugins-row-message"
        [compact]="message.kind === 'info'"
        [tone]="tone()"
        [role]="role()"
        [attr.data-kind]="message.kind"
      >
        <span class="text">{{ message.text }}</span>
        @if (message.link; as link) {
          <app-docs-link class="link" [url]="link.href">{{ link.text }}</app-docs-link>
        }
        <ng-content />
        @if (message.installPolicyWarning; as warning) {
          <p>{{ "pluginConsent.installPolicy.policyScope" | t }}</p>
          @for (finding of warning.details.findings; track $index) {
            <div class="finding">
              <strong>{{ "pluginConsent.installPolicy.severity." + finding.severity | t }}</strong>
              <p>{{ external(finding.message) }}</p>
              <details>
                <summary>{{ "pluginConsent.installPolicy.technicalDetails" | t }}</summary>
                <code>{{ finding.ruleId }}</code>
                @if (finding.file) {
                  <code>{{ finding.file }}{{ finding.line ? ":" + finding.line : "" }}</code>
                }
                @if (finding.evidence) {
                  <p>{{ external(finding.evidence) }}</p>
                }
              </details>
            </div>
          }
          @if (canContinue()) {
            <cds-button size="sm" kind="tertiary" [disabled]="busy()" (click)="proceed()">{{
              "pluginsPage.continueInstall" | t
            }}</cds-button>
          }
        }
      </app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;

      &:empty {
        display: none;
      }
    }

    [data-kind="info"] {
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }

    .text {
      white-space: pre-wrap;
    }

    .link {
      margin-inline-start: 0.35em;
    }

    p {
      margin: var(--space-2) 0;
    }

    .finding {
      margin-block: var(--space-3);
      overflow-wrap: anywhere;
    }

    summary {
      width: max-content;
      max-width: 100%;
      min-height: 24px;
      cursor: pointer;
    }

    code {
      display: block;
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginRowMessageView {
  readonly message = input.required<PluginRowMessage | undefined>();
  readonly busy = input(false, { transform: flag });
  /** Offers to install although the policy warned. */
  readonly canContinue = input(false, { transform: flag });
  /** The same request, with the warning accepted. */
  readonly continueInstall = output<PluginInstallRequest>();

  protected readonly external = formatUiExternalText;
  protected readonly tone = computed(() => {
    const kind = this.message()?.kind;
    return kind === "error" ? "danger" : kind === "warning" ? "warning" : "info";
  });
  protected readonly role = computed(() => {
    const message = this.message();
    return message?.kind === "error" ||
      (message?.kind === "warning" && message.installPolicyWarning)
      ? "alert"
      : "status";
  });

  protected proceed(): void {
    const warning = this.message()?.installPolicyWarning;
    if (warning && this.canContinue() && !this.busy()) {
      this.continueInstall.emit({ ...warning.request, acknowledgeInstallPolicyWarning: true });
    }
  }
}

/** The plugin uses interfaces that OpenClaw will remove. `showApis` names them. */
@Component({
  selector: "app-plugin-compatibility-notices",
  imports: [PluginRowMessageView, TranslatePipe],
  template: `
    @for (notice of messages(); track $index) {
      <app-plugin-row-message [message]="notice.message">
        @if (showApis() && notice.apis.length) {
          <dl [attr.aria-label]="'pluginsPage.compatibilityApis' | t">
            @for (api of notice.apis; track $index) {
              <div>
                <dt>
                  <code>{{ api.displayName }}</code>
                </dt>
                <dd>{{ api.replacement }}</dd>
              </div>
            }
          </dl>
        }
      </app-plugin-row-message>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-width: 0;

      &:empty {
        display: none;
      }
    }

    dl {
      display: grid;
      gap: var(--space-2);
      margin: var(--space-3) 0 0;
    }

    dd {
      margin: var(--space-1) 0 0;
    }

    code {
      font-family: var(--mono);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCompatibilityNotices {
  readonly notices = input.required<PluginCatalogItem["compatibilityNotices"]>();
  readonly showApis = input(false, { transform: flag });

  protected readonly messages = computed(() =>
    (this.notices() ?? []).map(({ apis, migrationGuideUrl, removalDate }) => ({
      apis,
      message: {
        kind: "info",
        text: removalDate
          ? t("pluginsPage.compatibilityDeprecatedDated", {
              date: formatDateMs(Date.parse(`${removalDate}T00:00:00Z`), {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              }),
            })
          : t("pluginsPage.compatibilityDeprecatedUndated"),
        ...(migrationGuideUrl
          ? {
              link: {
                href: migrationGuideUrl,
                text: t("pluginsPage.compatibilityDetails"),
              },
            }
          : {}),
      } satisfies PluginRowMessage,
    })),
  );
}
