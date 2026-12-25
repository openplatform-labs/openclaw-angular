import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { registerMcpManagementEnglish } from "@ui/i18n/locales/en-mcp-management.ts";
import { containsRedactedSentinel } from "@ui/lib/config-form-utils.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { MCP_SERVER_NAME_PATTERN, type McpServerSummary } from "@ui/lib/config/mcp-servers.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  mcpServerFieldNames,
  mcpServerHints,
  mcpServerSchema,
} from "@ui/pages/config/mcp-schema.ts";
import { isSensitivePathRevealed, toggleSensitivePathReveal } from "@ui/pages/config/view-state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ConfigTierGroups } from "../../../shared/config-form/config-tier-groups";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import type { ConfigPageProps } from "../shell/config-page-state";
import { editArgs } from "./server-args";

registerEnglishCatalog(registerMcpManagementEnglish);

const SERVERS_PATH = ["mcp", "servers"];

export type McpEditorConfig = Pick<
  ConfigPageProps,
  | "applying"
  | "forceShowAdvanced"
  | "formValue"
  | "loading"
  | "mutationAllowed"
  | "onAppearanceChange"
  | "onFormPatch"
  | "onFormRemove"
  | "onViewStateChange"
  | "rawAvailable"
  | "saving"
  | "schema"
  | "schemaLoading"
  | "showAdvancedSettings"
  | "uiHints"
  | "updating"
  | "viewState"
>;

/** The settings of one MCP server. A stored secret stays covered: typing replaces it. */
@Component({
  selector: "app-mcp-server-editor",
  imports: [ConfigTierGroups, SettingsRow, SettingsSegmented, TranslatePipe],
  templateUrl: "./mcp-server-editor.html",
  styleUrls: [
    "../../../shared/config-form/styles/field.css",
    "../../../shared/config-form/styles/row.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { class: "mcp-server-editor" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpServerEditor {
  readonly config = input.required<McpEditorConfig>();
  readonly server = input.required<McpServerSummary>();
  readonly linkedSetting = input<string | null>();
  readonly renamed = output<string>();

  /** The set of uncovered paths changes in place. */
  private readonly uncovered = signal(0);
  protected readonly nameError = signal<string | null>(null);
  protected readonly commandError = signal<string | null>(null);

  protected readonly path = computed(() => [...SERVERS_PATH, this.server().name], {
    equal: (previous, next) => previous.join("\n") === next.join("\n"),
  });
  protected readonly stdio = computed(() => this.server().transport === "stdio");
  private readonly servers = computed(
    () => asNullableRecord(asNullableRecord(this.config().formValue?.["mcp"])?.["servers"]) ?? {},
  );
  private readonly value = computed(() => asNullableRecord(this.servers()[this.server().name]));
  protected readonly command = computed(() => {
    const command = this.value()?.["command"];
    return typeof command === "string" ? command : "";
  });
  private readonly savedArgs = computed(() => {
    const args = this.value()?.["args"];
    return Array.isArray(args) ? (args as unknown[]) : [];
  });
  protected readonly args = computed(() => this.savedArgs().join("\n"));
  protected readonly transport = computed(() =>
    this.value()?.["transport"] === "streamable-http" ? "streamable-http" : "sse",
  );
  protected readonly transports = computed(() => [
    { value: "streamable-http" as const, label: t("mcpServers.transportStreamableHttp") },
    { value: "sse" as const, label: t("mcpServers.transportSse") },
  ]);
  protected readonly disabled = computed(() => {
    const config = this.config();
    return (
      config.loading ||
      config.saving ||
      config.applying ||
      config.updating ||
      config.schemaLoading ||
      !config.formValue ||
      config.mutationAllowed === false
    );
  });
  protected readonly revealAdvanced = computed(
    () => this.config().forceShowAdvanced === true || this.config().showAdvancedSettings === true,
  );

  private readonly schema = computed(() =>
    mcpServerSchema(this.config().schema, this.value(), this.stdio()),
  );
  private readonly fieldNames = computed(() => mcpServerFieldNames(this.config().schema));
  private readonly hints = computed(() => mcpServerHints(this.config().uiHints));
  protected readonly params = computed((): ConfigNodeRenderParams | null => {
    const schema = this.schema();
    const config = this.config();
    this.uncovered();
    return (
      schema && {
        schema,
        value: this.value(),
        path: this.path(),
        hints: this.hints(),
        rawAvailable: config.rawAvailable ?? true,
        unsupported: new Set(),
        disabled: this.disabled(),
        showLabel: false,
        showHeaderMeta: true,
        maskSensitive: true,
        isSensitivePathRevealed: (path) => isSensitivePathRevealed(config.viewState, path),
        onToggleSensitivePath: (path) => {
          toggleSensitivePathReveal(config.viewState, path);
          this.uncovered.update((count) => count + 1);
          config.onViewStateChange();
        },
        onPatch: config.onFormPatch,
        onRemove: config.onFormRemove,
      }
    );
  });
  /**
   * Each group edits the whole server, but shows only its own fields as such. The other fields with
   * a name stay out of its custom entries, and come back when it writes the whole server.
   */
  protected readonly tierParams = computed(() => {
    const config = this.config();
    const path = this.path();
    const saved = this.value();
    const names = this.fieldNames();
    return (tier: JsonSchema): Partial<ConfigNodeRenderParams> => {
      const outside = new Set(names.filter((name) => !(name in (tier.properties ?? {}))));
      const entries = (inside: boolean) =>
        Object.entries(saved ?? {}).filter(([name]) => outside.has(name) !== inside);
      return {
        value: saved && {
          ...Object.fromEntries(entries(true)),
          ...(outside.has("auth") ? {} : { auth: saved["auth"] === "oauth" }),
        },
        onPatch: (target, next) => {
          if (target.length === path.length) {
            return config.onFormPatch(target, {
              ...asNullableRecord(next),
              ...Object.fromEntries(entries(false)),
            });
          }
          if (target.length !== path.length + 1 || target.at(-1) !== "auth") {
            return config.onFormPatch(target, next);
          }
          return next === true ? config.onFormPatch(target, "oauth") : config.onFormRemove(target);
        },
      };
    };
  });

  protected setting(field?: string) {
    return configSettingId(field === undefined ? this.path() : [...this.path(), field]);
  }

  protected rename(field: HTMLInputElement): void {
    this.nameError.set(null);
    const servers = this.servers();
    const { name } = this.server();
    const next = field.value.trim();
    const reason =
      next === name
        ? null
        : Object.hasOwn(servers, next)
          ? t("mcpServers.nameTaken", { name: next })
          : !MCP_SERVER_NAME_PATTERN.test(next)
            ? t("mcpServers.nameInvalid")
            : containsRedactedSentinel(servers[name])
              ? t("configForm.renameRedactedBlocked")
              : null;
    if (next === name || reason) {
      field.value = name;
      this.nameError.set(reason);
      return;
    }
    const { [name]: moved, ...others } = servers;
    this.config().onFormPatch(SERVERS_PATH, { ...others, [next]: moved });
    this.renamed.emit(next);
  }

  protected setCommand(field: HTMLInputElement): void {
    const command = field.value.trim();
    field.value = command || this.command();
    this.commandError.set(command ? null : t("mcpServers.commandRequired"));
    if (command) this.config().onFormPatch([...this.path(), "command"], command);
  }

  protected setArgs(text: string): void {
    const args = editArgs(this.savedArgs(), text);
    const path = [...this.path(), "args"];
    if (args.length > 0) this.config().onFormPatch(path, args);
    else this.config().onFormRemove(path);
  }

  protected setTransport(transport: "streamable-http" | "sse"): void {
    this.config().onFormPatch([...this.path(), "transport"], transport);
  }

  protected showAdvanced(showAdvancedSettings: boolean): void {
    this.config().onAppearanceChange({ showAdvancedSettings });
  }
}
