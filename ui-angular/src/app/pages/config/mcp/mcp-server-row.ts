import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { shellEscapeBackslash } from "@openclaw-src/shared/shell-quote.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import type { McpServerRuntime } from "@ui/lib/config/mcp-server-status.ts";
import type { McpServerSummary } from "@ui/lib/config/mcp-servers.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import {
  SettingsStatus,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { MiddleTruncated, splitEnd } from "../../../shared/ui/middle-truncated";
import { Switch } from "../../../shared/ui/switch";

const STATUS: Partial<
  Record<McpServerRuntime["kind"], { readonly kind: SettingsStatusKind; readonly key: string }>
> = {
  connected: { kind: "ok", key: "mcpServers.statusToolsListed" },
  failing: { kind: "danger", key: "mcpServers.statusFailing" },
  "no-tools": { kind: "warn", key: "mcpServers.statusNoTools" },
  pending: { kind: "muted", key: "mcpServers.statusPending" },
};

const TLS = { "verify-off": "mcpPage.tlsVerifyOff", mtls: "mcpPage.mtls" } as const;

function quoteShellArg(value: string): string {
  return /^[A-Za-z0-9._:/-]+$/u.test(value) ? value : shellEscapeBackslash(value);
}

/**
 * One MCP server: its name, address and switch, and below them its tools, sign-in and commands. The
 * content of the tag are its settings.
 */
@Component({
  selector: "app-mcp-server-row",
  imports: [
    Button,
    CopyButton,
    IconDirective,
    MiddleTruncated,
    SettingsStatus,
    Switch,
    TranslatePipe,
  ],
  templateUrl: "./mcp-server-row.html",
  host: {
    class: "mcp-server-row",
    "[class.mcp-server-row--open]": "open()",
    "[class.mcp-server-row--off]": "!enabled()",
    "[attr.data-mcp-name]": "server().name",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpServerRow {
  readonly server = input.required<McpServerSummary>();
  readonly runtime = input.required<McpServerRuntime>();
  readonly open = input(false, { transform: flag });
  /** The side of the switch, also while the change is being saved. */
  readonly enabled = input.required<boolean>();
  readonly signedIn = input(false, { transform: flag });
  readonly canSignIn = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly saving = input(false, { transform: flag });
  readonly blockedReason = input<string | null>(null);
  readonly openChange = output<boolean>();
  readonly enabledChange = output<boolean>();
  readonly signIn = output();
  readonly remove = output();

  protected readonly chevronDown = chevronDown;
  protected readonly settingId = computed(() =>
    configSettingId(["mcp", "servers", this.server().name, "enabled"]),
  );
  protected readonly detailId = computed(
    () => `mcp-server-detail-${this.server().name.replace(/[^a-z0-9-]/giu, "-")}`,
  );
  protected readonly parts = computed(() => splitEnd(this.server().name));
  protected readonly status = computed(() =>
    this.server().enabled ? STATUS[this.runtime().kind] : undefined,
  );
  protected readonly facts = computed(() => {
    const { parallel, tls, toolFilter } = this.server();
    return [
      toolFilter && t("mcpPage.toolFilter"),
      parallel && t("mcpPage.parallel"),
      tls && t(TLS[tls]),
    ]
      .filter(Boolean)
      .join(" · ");
  });
  protected readonly note = computed(() => {
    const { enabled, signIn } = this.server();
    const runtime = this.runtime();
    const canSignIn = this.canSignIn();
    if (signIn === "profile") return t("mcpServers.profileSignIn");
    if (signIn === "requester") return t("mcpServers.requesterSignIn");
    if (!enabled) return null;
    switch (runtime.kind) {
      case "failing":
        return runtime.message;
      case "no-tools":
        return t(canSignIn ? "mcpServers.noToolsSignInHint" : "mcpServers.noToolsHint");
      case "pending":
        return t(canSignIn ? "mcpServers.signInHint" : "mcpServers.pendingHint");
      default:
        return canSignIn ? t("mcpServers.signInHint") : null;
    }
  });
  protected readonly command = computed(() => {
    const { auth, name, signIn } = this.server();
    return signIn === "profile" || signIn === "requester"
      ? null
      : `openclaw mcp ${auth === "oauth" ? "login" : "probe"} ${quoteShellArg(name)}`;
  });
  /** The owner decides, so the switch goes back until `enabled` changes. */
  protected readonly request = (enabled: boolean): boolean => {
    this.enabledChange.emit(enabled);
    return false;
  };
}
