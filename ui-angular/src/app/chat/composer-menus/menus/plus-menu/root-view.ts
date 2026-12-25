import { registerChatComposerMenuEnglish } from "@ui/i18n/locales/en-chat-composer-menu.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  countSessionToolOverrides,
  nextWebSearchToolOverrides,
  resolveWebSearchToolOverrideState,
} from "@ui/lib/sessions/tool-overrides.ts";
import { useNativeAttachmentSourceMenu } from "@ui/pages/chat/components/chat-attachment-picker-policy.ts";
import type { PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import {
  backItem,
  divider,
  group,
  item,
  message,
  scrollGroup,
  toggleItem,
  type PlusMenuEntry,
} from "./plus-menu-entries";
import type { CapabilityInput, PlusMenuInput, PlusMenuRootToggle } from "./plus-menu-options";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatComposerMenuEnglish);
registerMcpAppEnglish();

export type AttachmentSource = "camera" | "photo" | "file" | "media";
/** Whether the Gateway takes files, only images, or nothing. */
export type AttachmentMode = "off" | "images" | "all";

export const isAttachmentSource = (id: string): id is AttachmentSource =>
  id === "camera" || id === "photo" || id === "file" || id === "media";

/** On an iPhone the browser itself asks for the source, so there is one row. */
export function attachmentItems(mode: AttachmentMode): readonly PlusMenuEntry[] {
  if (mode === "off") {
    return [];
  }
  if (useNativeAttachmentSourceMenu()) {
    return [
      group("attachment-sources", [item("file", t("chat.composer.attach"), { icon: "paperclip" })]),
    ];
  }
  const camera = item("camera", t("chat.composer.cameraInput"), { icon: "camera" });
  return [
    group(
      "attachment-sources",
      mode === "images"
        ? [camera, item("photo", t("chat.composer.attachPhoto"), { icon: "image" })]
        : [
            camera,
            item("media", t("chat.composer.attachMedia"), { icon: "image" }),
            item("file", t("chat.composer.attachFileOption"), { icon: "paperclip" }),
          ],
    ),
  ];
}

/** An "on" that was saved before web search was turned off for everybody. It can be cleared. */
const isStaleWebSearch = ({ capabilities, toolOverrides }: CapabilityInput) =>
  !capabilities.webSearchBaseEnabled && toolOverrides?.webSearch === true;

function webSearchItem(input: CapabilityInput): PlusMenuEntry {
  const { capabilities, toolOverrides } = input;
  const { webSearchBaseEnabled: base, mutationBlockedReason: blocked } = capabilities;
  const stale = isStaleWebSearch(input);
  return toggleItem("toggle-web-search", t("chat.composer.menu.webSearch"), {
    icon: "globe",
    checked: resolveWebSearchToolOverrideState(base, toolOverrides?.webSearch),
    disabled: blocked !== null || (!base && !stale),
    reason:
      blocked ??
      (stale
        ? t("chat.composer.menu.webSearchClearStaleEnable")
        : base
          ? undefined
          : t("chat.composer.menu.webSearchGloballyDisabled")),
  });
}

export function toggleWebSearch(input: CapabilityInput): void {
  const { capabilities, toolOverrides } = input;
  const { webSearchBaseEnabled: base } = capabilities;
  if (capabilities.mutationBlockedReason || (!base && !isStaleWebSearch(input))) {
    return;
  }
  capabilities.onPatchToolOverrides(
    nextWebSearchToolOverrides(
      toolOverrides,
      base && !resolveWebSearchToolOverrideState(base, toolOverrides?.webSearch),
      base,
    ),
  );
}

function capabilityItems({ capabilities, toolOverrides }: CapabilityInput): PlusMenuEntry[] {
  const entries: PlusMenuEntry[] = [
    item("open-skills", t("chat.composer.menu.skills"), { icon: "book", opens: true }),
    item("open-connectors", t("chat.composer.menu.connectors"), { icon: "plug", opens: true }),
    webSearchItem({ capabilities, toolOverrides }),
  ];
  const { mutationBlockedReason } = capabilities;
  if (mutationBlockedReason === t("chat.composer.menu.offlineBlocked")) {
    entries.push(message("capability-blocked", mutationBlockedReason));
  }
  if (countSessionToolOverrides(toolOverrides) > 0) {
    entries.push(
      divider("overrides-divider"),
      item("open-session-tools", t("chat.composer.menu.sessionTools"), {
        icon: "slidersHorizontal",
        opens: true,
      }),
    );
  }
  return entries;
}

/** Port of `rootItems` in ui/src/pages/chat/components/chat-composer-plus-menu-body.tsx. */
export function rootEntries(
  input: PlusMenuInput,
  options: {
    readonly attachments: readonly PlusMenuEntry[];
    readonly toggles: readonly PlusMenuRootToggle[];
    readonly actions: readonly PluginActionItem[];
    readonly resources: boolean;
    readonly microphone: boolean;
  },
): readonly PlusMenuEntry[] {
  const { capabilities, toolOverrides } = input;
  const { attachments } = options;
  const entries: PlusMenuEntry[] = options.toggles.map((toggle) =>
    toggleItem(toggle.value, toggle.label, { ...toggle, reason: toggle.title }),
  );
  if (capabilities) {
    entries.push(...capabilityItems({ capabilities, toolOverrides }));
  }
  const plugins = new Map(options.actions.map((action) => [action.pluginId, action.pluginName]));
  if (plugins.size > 0) {
    if (entries.length > 0) {
      entries.push(divider("plugin-actions-divider"));
    }
    for (const [pluginId, name] of plugins) {
      entries.push(item(`plugin:${pluginId}`, name, { icon: "plug", pluginId, opens: true }));
    }
  }
  if (options.resources) {
    entries.push(item("open-resources", t("mcpApp.resources"), { icon: "link", opens: true }));
  }
  if (options.microphone) {
    entries.push(
      item("open-microphone", t("chat.composer.microphoneOptions"), { icon: "mic", opens: true }),
    );
  }
  if (entries.length === 0) {
    return attachments;
  }
  return [
    scrollGroup(
      "root-list",
      attachments.length > 0 ? [...entries, divider("attachment-divider")] : entries,
    ),
    ...attachments,
  ];
}

/** What one plugin offers. Null when it offers nothing any more. */
export function pluginEntries(
  actions: readonly PluginActionItem[],
  pluginId: string,
): readonly PlusMenuEntry[] | null {
  const own = actions.filter((action) => action.pluginId === pluginId);
  const [first] = own;
  return first
    ? [
        backItem(first.pluginName),
        divider("plugin-header-divider"),
        scrollGroup(
          "plugin-options",
          own.map((action) =>
            item(
              `action:${action.key}`,
              action.running ? `${t("common.cancel")}: ${action.label}` : action.label,
              { icon: action.running ? "square" : action.icon, disabled: action.disabled },
            ),
          ),
        ),
      ]
    : null;
}
