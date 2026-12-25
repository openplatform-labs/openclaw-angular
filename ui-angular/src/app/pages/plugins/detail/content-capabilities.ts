import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import {
  PLUGIN_UI_CAPABILITIES,
  type PluginUiCapability,
} from "@ui/../../packages/gateway-protocol/src/plugin-ui-capabilities.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import type { PluginDiscoveryDetailResult } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { iconFor } from "../../../shared/ui/icons";
import { CAPABILITY_FAMILY_ICONS, EXTENSION_ICONS } from "../parts/capability-icons";
import { PLUGIN_CAPABILITY_FAMILIES } from "../state/catalog-filters";
import type { PluginToolRow } from "../state/installed-plugins";
import type { PluginMcpPreview, PluginToolPreview } from "../state/plugin-preview";
import { PluginCapabilityRow, PluginCapabilitySection } from "./capability-section";
import { PluginPreviewIcon } from "./preview-identity";
import { PluginToolRowView } from "./tool-row";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginSkillEntry = { name: string; description?: string };

/** What a plugin contains: capabilities, places in this app, skills, tools and MCP servers. */
@Component({
  selector: "app-plugin-content-capabilities",
  imports: [
    PluginCapabilityRow,
    PluginCapabilitySection,
    PluginPreviewIcon,
    PluginToolRowView,
    TranslatePipe,
  ],
  templateUrl: "./content-capabilities.html",
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginContentCapabilities {
  readonly contracts = input<Readonly<Record<string, readonly string[]>>>();
  readonly uiCapabilities = input<readonly PluginUiCapability[]>();
  readonly skills = input<readonly PluginSkillEntry[]>([]);
  readonly tools = input<readonly PluginToolRow[]>([]);
  readonly mcpServers = input<readonly string[]>([]);
  readonly mcpServerDetails = input<PluginDiscoveryDetailResult["detail"]["mcpServerDetails"]>();
  /** The plugin itself, which a single MCP server is shown as. */
  readonly app = input<PluginMcpPreview["app"]>();
  readonly canChangeTools = input(false, { transform: flag });
  readonly savingTools = input(false, { transform: flag });
  readonly toolRulesFailed = input(false, { transform: flag });

  readonly openSkill = output<PluginSkillEntry>();
  readonly openTool = output<PluginToolPreview>();
  readonly openMcpServer = output<PluginMcpPreview>();
  readonly allowTool = output<{ id: string; allowed: boolean }>();

  protected readonly icons = { skill: iconFor("bookOpenText") };
  protected readonly familyIcons = CAPABILITY_FAMILY_ICONS;
  protected readonly extensionIcons = EXTENSION_ICONS;
  protected readonly families = computed(() =>
    PLUGIN_CAPABILITY_FAMILIES.map(({ family }) => family).filter(
      (family) => this.contracts()?.[family]?.length,
    ),
  );
  protected readonly extensions = computed(() =>
    PLUGIN_UI_CAPABILITIES.filter((capability) => this.uiCapabilities()?.includes(capability)),
  );
  protected readonly toolRules = computed(() => this.tools().some(({ access }) => access));
  protected readonly servers = computed(() => {
    const names = this.mcpServers();
    const app = names.length === 1 ? this.app() : undefined;
    return names.map((name) => ({
      name: app?.name.trim() || name,
      description: app?.description?.trim(),
      iconUrl: app?.iconUrl,
      preview: { ...this.mcpServerDetails()?.find((entry) => entry.name === name), name, app },
    }));
  });
}
