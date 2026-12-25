import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { t } from "@ui/lib/reactive/i18n.ts";
import { extractQuickSettingsSecurity } from "@ui/pages/config/security-model.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { ConfigEditorView } from "../editor/config-editor-view";
import { ConfigPageService } from "../shell/config-page.service";
import { createHostPolicy } from "./host-policy";
import { SecurityRows } from "./security-rows";

/** Groups that a closed disclosure describes by their own switch. */
const SWITCHED_GROUPS = new Set(["approvals.exec", "approvals.plugin", "security.installPolicy"]);

function summarizeObject(path: Array<string | number>, value: unknown): string | null {
  if (!SWITCHED_GROUPS.has(path.join("."))) return null;
  return t(asNullableRecord(value)?.["enabled"] === true ? "common.enabled" : "common.disabled");
}

function hostOf(url: string | undefined): string | null {
  return url && URL.canParse(url) ? new URL(url).hostname : null;
}

@Component({
  selector: "app-security-section",
  imports: [ConfigEditorView, SecurityRows],
  template: `
    <section class="security-page">
      <app-security-rows
        [security]="security()"
        [busy]="page.state.mutationDisabled()"
        (openPage)="context.navigate($event)"
        (browserEnabledChange)="setBrowserEnabled($event)"
        (toolProfileChange)="setToolProfile($event)"
      />
      <app-config-editor [editor]="page.editor" [curatedSections]="curated()" />
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecuritySection {
  protected readonly page = inject(ConfigPageService);
  protected readonly context = inject(APPLICATION_CONTEXT);

  private readonly hostPolicy = createHostPolicy(this.context.gateway);
  private readonly report = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot.hello?.snapshot,
  );
  protected readonly security = computed(() => {
    const report = this.report();
    const { configLoaded, gatewayUrl } = this.page.state.configProps();
    return extractQuickSettingsSecurity(this.page.state.configObject(), {
      configLoaded,
      authMode: report?.authMode,
      connectedHost: hostOf(gatewayUrl),
      bindHost: report?.bindHost,
      tailscaleMode: report?.tailscaleMode,
      execApprovalDefaults: this.hostPolicy(),
    });
  });
  protected readonly curated = computed(() => ({
    approvals: { label: t("quickSettings.security.forwardingTitle"), summarizeObject },
    security: { label: t("quickSettings.security.policiesTitle"), summarizeObject },
  }));

  protected setBrowserEnabled(enabled: boolean): void {
    const { runtimeConfig } = this.context;
    if (enabled) runtimeConfig.removeFormValue(["browser", "enabled"]);
    else runtimeConfig.patchForm(["browser", "enabled"], false);
  }

  protected setToolProfile(profile: string): void {
    const { runtimeConfig } = this.context;
    if (profile) runtimeConfig.patchForm(["tools", "profile"], profile);
    else runtimeConfig.removeFormValue(["tools", "profile"]);
  }
}
