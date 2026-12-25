import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import { expect } from "vitest";
import { ChatClawHubCard } from "../clawhub/clawhub-card";
import { mountView } from "./mount-view";
import { createClient, createContext, createGateway } from "./plugin-gateway";
import { withContext } from "./widget-cards";

export const recommendation: Extract<ClawHubRecommendation, { kind: "plugin" }> = {
  type: "clawhub",
  kind: "plugin",
  id: "ch_d2hhdHNhcHA",
  name: "WhatsApp",
  description: "WhatsApp Web chats",
  official: true,
  installed: false,
};

export const skillRecommendation: ClawHubRecommendation = {
  type: "clawhub",
  kind: "skill",
  id: "@openclaw/calendar",
  skillRef: "@openclaw/calendar",
  registry: "https://clawhub.ai",
  name: "Calendar",
  official: true,
  installed: false,
};

export const part = (card: ParentNode, name: string) =>
  card.querySelector<HTMLElement>(`.chat-clawhub-card__${name}`);
export const partText = (card: ParentNode, name: string) => part(card, name)?.textContent?.trim();
export const primaryOf = (card: ParentNode) => part(card, "primary") as HTMLButtonElement | null;

export function expectPublisher(card: ParentNode, name: string): void {
  const title = part(card, "name")!;
  const publisher = title.querySelector(".plugin-card-author");
  expect(publisher?.textContent).toBe("@openclaw");
  expect(title.textContent?.trim().startsWith(name)).toBe(true);
  expect(
    publisher!.compareDocumentPosition(title.querySelector(".plugin-official-badge")!) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).not.toBe(0);
  expect(publisher?.tagName).toBe("SPAN");
}

export function detail(
  installed: boolean,
  catalog: { official?: boolean; author?: string; imageUrl?: string; packageName?: string } = {},
  local: { pluginId?: string; action?: string; state?: string } = {},
) {
  return {
    plugin: {
      id: recommendation.id,
      catalog: { name: "WhatsApp", summary: "WhatsApp Web chats", official: true, ...catalog },
      local: { installed, action: installed ? "manage" : "install", ...local },
    },
    detail: { packageName: catalog.packageName ?? "@openclaw/whatsapp" },
  };
}

export function mountCard(
  handler: (method: string, params: unknown) => Promise<unknown>,
  initial: ClawHubRecommendation = recommendation,
  agentId = "main",
) {
  const { client, request } = createClient(handler);
  const harness = createGateway(client);
  const context = createContext(harness.gateway);
  const view = mountView(
    ChatClawHubCard,
    { recommendation: initial, agentId, sessionKey: "global" },
    { providers: withContext(context) },
  );
  return {
    card: view.host,
    context,
    request,
    harness,
    client,
    unmount: view.unmount,
    setRecommendation: (next: ClawHubRecommendation | undefined) =>
      view.set({ recommendation: next }),
  };
}
