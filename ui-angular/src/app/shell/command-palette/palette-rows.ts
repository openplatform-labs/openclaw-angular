import type { AgentIdentityResult, GatewayAgentRow } from "@ui/api/types.ts";
import {
  commandPaletteCategoryLabel,
  type CommandPaletteItem,
} from "@ui/components/command-palette-catalog-search.ts";
import type { createPaletteResults } from "@ui/components/command-palette-matches.ts";
import { pageDestination } from "@ui/components/command-palette-navigation.ts";
import {
  resolveSessionPreferredFace,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import { resolveUiSessionRowAgentId } from "@ui/lib/sessions/session-key.ts";
import type { PaletteProps } from "./palette-props";

export type PaletteResults = ReturnType<ReturnType<typeof createPaletteResults>>;

export const paletteOptionId = (index: number): string => `cmd-palette-option-${index}`;

/** The result that Enter opens: the chosen one while it is in the list, else the first. */
export const paletteActiveIndex = (
  items: readonly CommandPaletteItem[],
  activeId: string | null,
): number =>
  Math.max(
    0,
    items.findIndex((item) => item.id === activeId),
  );

export type PaletteRow = {
  readonly key: string;
  readonly id: string;
  readonly index: number;
  readonly item: CommandPaletteItem;
  /** For opening the result in another tab. Commands have none. */
  readonly href: string | null;
  readonly agent: GatewayAgentRow | undefined;
  readonly identity: AgentIdentityResult | null | undefined;
};

export type PaletteGroup = {
  readonly category: string;
  readonly label: string;
  readonly rows: readonly PaletteRow[];
};

function rowHref(item: CommandPaletteItem, props: PaletteProps): string | null {
  const { basePath, defaultAgentId, mainKey } = props;
  const page = pageDestination(item, props);
  const { session } = item;
  if (page || !session) {
    return page?.href || null;
  }
  return session.key.isWellFormed()
    ? sessionNavigationTarget({
        face: resolveSessionPreferredFace(session),
        sessionKey: session.key,
        fallbackAgentId: defaultAgentId,
        row: session,
        mainKey,
        basePath,
        exactKey: true,
      }).href
    : null;
}

/** The results in their groups, as rows of the list. */
export function paletteGroups(results: PaletteResults, props: PaletteProps): PaletteGroup[] {
  let index = 0;
  return results.grouped.map(([category, items]) => ({
    category,
    label: commandPaletteCategoryLabel(category),
    rows: items.map((item): PaletteRow => {
      const agentId = item.session
        ? resolveUiSessionRowAgentId(item.session, props.defaultAgentId)
        : item.agentId;
      const position = index++;
      return {
        key: `${item.category}:${item.id}`,
        id: paletteOptionId(position),
        index: position,
        item,
        href: rowHref(item, props),
        agent: agentId
          ? (props.agents.find((agent) => agent.id === agentId) ?? { id: agentId })
          : undefined,
        identity: props.agentIdentity?.get(agentId),
      };
    }),
  }));
}
