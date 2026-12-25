import type { TemplateRef } from "@angular/core";
import type {
  NativeGateway,
  NativeGatewaysCapability,
  NativeGatewaysSnapshot,
} from "@ui/app/native-gateways.runtime.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import {
  COMMUNITY_DISCORD_URL,
  OFFICIAL_SUPPORT_URL,
  SUGGEST_FEATURE_URL,
} from "@ui/lib/product-links.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { MenuItem, MenuItemContext } from "../../../shared/floating/menu";
import { sidebarMenuAction } from "./sidebar-dropdown";

export const GATEWAY = "gateway:";
export const HELP_LINK = "link:";

const HELP_LINKS: readonly { href: string; icon: IconName; labelKey: string }[] = [
  { href: "https://docs.openclaw.ai", icon: "book", labelKey: "common.docs" },
  { href: OFFICIAL_SUPPORT_URL, icon: "messageSquare", labelKey: "agentChip.getHelp" },
  { href: COMMUNITY_DISCORD_URL, icon: "users", labelKey: "agentChip.discord" },
  { href: SUGGEST_FEATURE_URL, icon: "messageSquarePlus", labelKey: "common.suggestFeature" },
  {
    href: "https://docs.openclaw.ai/releases",
    icon: "scrollText",
    labelKey: "agentChip.viewChangelog",
  },
];

export function helpMenu(): MenuItem {
  return sidebarMenuAction("command:help", t("agentChip.help"), "circleQuestionMark", {
    class: "sidebar-identity-menu__help",
    children: HELP_LINKS.map(({ href, icon, labelKey }) =>
      sidebarMenuAction(HELP_LINK + encodeURIComponent(href), t(labelKey), icon, {
        href,
        target: EXTERNAL_LINK_TARGET,
        rel: buildExternalLinkRel(),
        attributes: { "data-new-tab-action": "" },
      }),
    ),
  });
}

export const currentGateway = (snapshot: NativeGatewaysSnapshot | null | undefined) =>
  snapshot?.gateways.find(({ id }) => id === snapshot.currentId);

/** The Gateways that the app around this page knows. The pictures get the item as their context. */
export function gatewaysMenu(
  snapshot: NativeGatewaysSnapshot | null,
  pictures: {
    readonly health: TemplateRef<MenuItemContext>;
    readonly details: TemplateRef<MenuItemContext>;
  },
): MenuItem {
  const current = currentGateway(snapshot);
  return {
    id: "command:gateways",
    label: current?.name ?? t("nav.gateway.sectionLabel"),
    icon: current && pictures.health,
    details: current?.isPrimary ? pictures.details : undefined,
    children: [
      ...(snapshot?.gateways ?? []).map((gateway): MenuItem => ({
        id: GATEWAY + encodeURIComponent(gateway.id),
        label: gateway.name,
        type: "radio",
        checked: gateway === current,
        icon: pictures.health,
        details: gateway.isPrimary ? pictures.details : undefined,
      })),
      ...(current?.canPromote
        ? [sidebarMenuAction("command:gateway-set-primary", t("nav.gateway.setPrimary"), "star")]
        : []),
      sidebarMenuAction("command:gateway-settings", t("nav.gateway.openSettings"), "settings"),
    ],
  };
}

/** The Gateway of a row made by gatewaysMenu. */
export function gatewayOf(
  snapshot: NativeGatewaysSnapshot | null,
  itemId: string,
): NativeGateway | undefined {
  return itemId.startsWith(GATEWAY)
    ? snapshot?.gateways.find(({ id }) => itemId === GATEWAY + encodeURIComponent(id))
    : currentGateway(snapshot);
}

/** What a choice in the menu asks of the app around this page. False when it is not about that. */
export function runGatewayChoice(id: string, capability: NativeGatewaysCapability | null): boolean {
  if (id.startsWith(GATEWAY)) {
    const gateway = decodeURIComponent(id.slice(GATEWAY.length));
    if (gateway !== capability?.snapshot?.currentId) {
      capability?.select(gateway);
    }
    return true;
  }
  if (id === "command:gateway-set-primary") {
    const current = currentGateway(capability?.snapshot);
    if (current?.canPromote) {
      capability?.setPrimary(current.id);
    }
    return true;
  }
  if (id === "command:gateway-settings") {
    capability?.openSettings();
    return true;
  }
  return false;
}
