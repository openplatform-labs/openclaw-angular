import {
  getSkillDisplayName,
  getSlashCommandCategoryLabel,
  getSlashCommandDescription,
  getSlashCommandTitle,
  type SlashCommandCategory,
  type SlashCommandDef,
} from "@ui/lib/chat/commands.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { paneDomId } from "@ui/pages/chat/components/chat-composer-dom.ts";
import {
  getActiveSkillMenuOptionId,
  isSkillMenuVisible,
  skillOptionId,
  type SkillMenu,
  type SkillMenuHost,
  type SkillMenuState,
} from "@ui/pages/chat/components/chat-composer-skill-menu-state.ts";
import {
  getActiveSlashMenuOptionId,
  getSlashArgOptionId,
  getSlashCommandOptionId,
  isSlashMenuVisible,
  type SlashMenu,
  type SlashMenuHost,
  type SlashMenuState,
} from "@ui/pages/chat/components/chat-composer-slash-menu-state.ts";
import type { IconName } from "../../../shared/ui/icons";
import {
  matchedName,
  menuOption,
  plainName,
  type ComposerMenuGroup,
  type ComposerMenuList,
  type ComposerMenuOption,
} from "./menu-option";
import type { SlashMenuCurrentValues } from "./slash-menu-values";

export interface SlashMenuView extends ComposerMenuList {
  /** The commands, or the values that the chosen command takes. */
  readonly mode: "commands" | "arguments";
  readonly groups: readonly ComposerMenuGroup[];
}

export interface SkillMenuView extends ComposerMenuList {
  readonly heading: string;
  readonly loading: boolean;
  readonly options: readonly ComposerMenuOption[];
}

const commandIcon = (command: SlashCommandDef): IconName =>
  command.source === "skill" ? "sparkles" : (command.icon ?? "terminal");

function commandOption(
  menu: SlashMenu,
  host: SlashMenuHost,
  command: SlashCommandDef,
  index: number,
  query: string,
  values: SlashMenuCurrentValues,
): ComposerMenuOption {
  const title = getSlashCommandTitle(command, t);
  const external = command.source === "skill" || command.source === "plugin";
  return menuOption({
    id: getSlashCommandOptionId(host.paneId, command),
    active: index === menu.state.slashMenuIndex,
    icon: { kind: "icon", name: commandIcon(command) },
    name: title ? plainName(title) : matchedName(command.name, query, "/"),
    args: command.args,
    // A row is not a sentence. "..." stays.
    description: getSlashCommandDescription(command).replace(/(?<!\.)\.$/u, ""),
    value: external ? undefined : values[command.key]?.label,
    opensChoices:
      (command.key !== "goal" || !host.activateComposerMode) &&
      host.resolveArgOptions(command).length > 0,
    select: () => menu.selectCommand(command, host),
    hover: () => menu.hover(index),
  });
}

function commandGroups(
  menu: SlashMenu,
  host: SlashMenuHost,
  query: string,
  values: SlashMenuCurrentValues,
): readonly ComposerMenuGroup[] {
  const groups: {
    category: SlashCommandCategory | "skills";
    options: ComposerMenuOption[];
  }[] = [];
  const { slashMenuItems }: SlashMenuState = menu.state;
  for (const [index, command] of slashMenuItems.entries()) {
    const category = command.source === "skill" ? "skills" : (command.category ?? "session");
    const option = commandOption(menu, host, command, index, query, values);
    const last = groups.at(-1);
    if (last && last.category === category) {
      last.options.push(option);
    } else {
      groups.push({ category, options: [option] });
    }
  }
  return groups.map(({ category, options }, index) => ({
    key: `${index}:${category}`,
    heading:
      category === "skills" ? t("chat.skills.label") : getSlashCommandCategoryLabel(category),
    options,
  }));
}

/** Port of ui/src/pages/chat/components/chat-composer-slash-menu.tsx and its options. */
export function resolveSlashMenuView(
  menu: SlashMenu,
  host: SlashMenuHost,
  draft: string,
  values: SlashMenuCurrentValues,
): SlashMenuView | null {
  const state: SlashMenuState = menu.state;
  if (!isSlashMenuVisible(state)) {
    return null;
  }
  const list = {
    listboxId: paneDomId(host.paneId, "slash-menu-listbox"),
    activeId: getActiveSlashMenuOptionId(state, host.paneId),
  };
  const { slashMenuCommand: command } = state;
  if (state.slashMenuMode !== "args") {
    return {
      ...list,
      mode: "commands",
      label: t("chat.commands.menu"),
      revision: state.slashMenuItems,
      groups: commandGroups(menu, host, draft.slice(1), values),
    };
  }
  const name = command?.name ?? "";
  const current = values[command?.key ?? ""]?.value;
  return {
    ...list,
    mode: "arguments",
    label: t("chat.commands.arguments"),
    revision: state.slashMenuArgItems,
    groups: [
      {
        key: "arguments",
        heading: `/${name} ${command ? getSlashCommandDescription(command) : ""}`.trimEnd(),
        options: state.slashMenuArgItems.map((arg, index) =>
          menuOption({
            id: getSlashArgOptionId(host.paneId, name, arg),
            active: index === state.slashMenuIndex,
            current: arg === current,
            keepsFocus: false,
            icon: arg === current ? { kind: "icon", name: "check" } : null,
            name: plainName(arg || `/${name}`),
            select: () => menu.selectArg(arg, host),
            hover: () => menu.hover(index),
          }),
        ),
      },
    ],
  };
}

/** Port of ui/src/pages/chat/components/chat-composer-skill-menu.tsx and its options. */
export function resolveSkillMenuView(menu: SkillMenu, host: SkillMenuHost): SkillMenuView | null {
  const state: SkillMenuState = menu.state;
  if (!isSkillMenuVisible(state)) {
    return null;
  }
  const loading = state.skillCommandRefreshPending || state.skillMenuItems.length === 0;
  const query = state.skillMenuTarget?.query ?? "";
  return {
    listboxId: paneDomId(host.paneId, "skill-menu-listbox"),
    label: t("chat.skills.menu"),
    activeId: getActiveSkillMenuOptionId(state, host.paneId),
    revision: state.skillMenuItems,
    heading: t(loading ? "chat.skills.loading" : "chat.skills.label"),
    loading,
    options: loading
      ? []
      : state.skillMenuItems.map((command, index) =>
          menuOption({
            id: skillOptionId(host.paneId, command),
            active: index === state.skillMenuIndex,
            icon: { kind: "icon", name: "sparkles" },
            name: matchedName(getSkillDisplayName(command), query),
            description: getSlashCommandDescription(command),
            select: () => menu.select(command, host),
            hover: () => menu.hover(index),
          }),
        ),
  };
}
