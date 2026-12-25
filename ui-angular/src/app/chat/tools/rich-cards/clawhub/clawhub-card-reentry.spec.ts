import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import type { TemplatePluginInstallNotice } from "@openclaw-src/shared/template-install-notice.js";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { pluginInstallOperations } from "@ui/pages/plugins/install-progress.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { waitFor } from "../../cards/testing/settle";
import { part } from "../testing/clawhub-cards";
import { mountView } from "../testing/mount-view";
import { createClient, createContext, createGateway, stubIcons } from "../testing/plugin-gateway";
import { withContext } from "../testing/widget-cards";
import { ChatClawHubCard } from "./clawhub-card";
import { provideTranscriptPluginCards } from "./clawhub-card-updates";
import { ChatTemplatePluginCards } from "./template-plugin-card";

beforeEach(() => void stubIcons());

type Scope = { readonly sessionKey: string; readonly agentId: string };

@Component({
  selector: "app-test-transcript",
  imports: [ChatClawHubCard],
  template: `
    @for (target of scopes(); track target) {
      <openclaw-chat-clawhub-card
        class="chat-clawhub-install"
        [recommendation]="recommendation()"
        [sessionKey]="target.sessionKey"
        [agentId]="target.agentId"
      />
    }
  `,
  providers: [provideTranscriptPluginCards()],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Transcript {
  readonly scopes = input<readonly Scope[]>([]);
  readonly recommendation = input.required<ClawHubRecommendation>();
}

function setup(lazy = false) {
  const recommendation: ClawHubRecommendation = {
    type: "clawhub",
    kind: "plugin",
    id: "ch_calendar",
    name: "Calendar",
    official: true,
    installed: false,
    ...(lazy ? { loadOn: "interaction" as const } : {}),
  };
  const detail = (installed: boolean, official = true) => ({
    plugin: {
      id: recommendation.id,
      catalog: { name: "Trail Calendar", official },
      local: { installed, action: installed ? "manage" : "install" },
    },
    detail: { packageName: "@openclaw/calendar" },
  });
  const { client, request } = createClient(async () => detail(true));
  const harness = createGateway(client);
  const context = createContext(harness.gateway);
  const subscribe = vi.spyOn(harness.gateway, "subscribe");
  const view = mountView(
    Transcript,
    { scopes: [], recommendation },
    { providers: withContext(context) },
  );
  const show = (sessionKey = "trip", agentId = "main") =>
    view.set({ scopes: [{ sessionKey, agentId }] });
  const hide = () => {
    view.set({ scopes: [] });
    expect(view.host.querySelector(".chat-clawhub-card")).toBeNull();
  };
  const button = (action: string) => part(view.host, action) as HTMLButtonElement | null;
  return { show, hide, view, button, client, harness, request, detail, subscribe, context };
}

it("retains only installed presentation in the same session and agent until invalidated", async () => {
  const { show, hide, button, harness, request, detail, subscribe, client, context } = setup();
  show();
  await waitFor(() => expect(button("manage")).not.toBeNull());
  hide();
  const subscriptions = subscribe.mock.calls.length;
  async function returning(retained: boolean, sessionKey = "trip", agentId = "main") {
    const refresh = Promise.withResolvers<ReturnType<typeof detail>>();
    request.mockReturnValueOnce(refresh.promise);
    const reads = request.mock.calls.length;
    show(sessionKey, agentId);
    await waitFor(() => expect(request).toHaveBeenCalledTimes(reads + 1));
    await waitFor(() => expect(Boolean(button("manage"))).toBe(retained));
    if (retained) {
      button("manage")!.click();
      expect(context.navigate).toHaveBeenCalledWith("plugins", {
        pathname: "/plugins/ch_calendar",
        search: "",
      });
      expect(request).toHaveBeenCalledTimes(reads + 1);
    }
    refresh.resolve(detail(true));
    await waitFor(() => expect(button("manage")).not.toBeNull());
    hide();
  }
  await returning(false, "other");
  await returning(false, "trip", "research");
  await returning(true);
  request.mockResolvedValueOnce(detail(false));
  show();
  await waitFor(() => expect(button("install")).not.toBeNull());
  hide();
  await returning(false);
  harness.publishPlugins();
  await returning(false);
  await pluginInstallOperations(harness.gateway).run(
    client,
    { source: "clawhub", packageName: "@openclaw/calendar" },
    "install:ch_calendar",
  );
  await returning(false);
  harness.emit(client, true, {
    hello: gatewayHelloForMethods(["plugins.catalog.get"], ["operator.read"]),
  });
  await returning(false);
  window.dispatchEvent(new Event("focus"));
  await returning(false);
  harness.emit(client, false);
  show();
  await waitFor(() => expect(button("retry")).not.toBeNull());
  hide();
  harness.emit(client, true);
  await returning(false);
  expect(subscribe).toHaveBeenCalledTimes(subscriptions);
});

it("rechecks official installation on return and retires clicks on permission loss", async () => {
  const { show, hide, view, button, harness, request, detail, client, context } = setup();
  request.mockResolvedValueOnce(detail(false));
  show();
  await waitFor(() => expect(button("install")).not.toBeNull());
  const previous = button("install")!;
  hide();
  const refresh = Promise.withResolvers<ReturnType<typeof detail>>();
  request.mockReturnValueOnce(refresh.promise);
  show();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(button("install")).toBeNull();
  previous.click();
  refresh.resolve(detail(false, false));
  await waitFor(() => expect(button("install")).not.toBeNull());
  button("install")!.click();
  expect(context.navigate).toHaveBeenCalledWith(
    "plugins",
    expect.objectContaining({ search: "?action=install" }),
  );
  hide();
  request.mockResolvedValueOnce(detail(false));
  show();
  await waitFor(() => expect(button("install")).not.toBeNull());
  const retired = button("install")!;
  harness.emit(client, true, { hello: gatewayHelloForMethods([], []) });
  retired.click();
  await waitFor(() => expect(view.host.textContent).toContain("Permission required"));
  expect(button("install")).toBeNull();
  expect(request.mock.calls.map(([method]) => method)).toEqual(
    Array(3).fill("plugins.catalog.get"),
  );
});

it("keeps a clicked welcome card on live status when it returns to view", async () => {
  const { show, hide, button, request } = setup(true);
  show();
  await waitFor(() => expect(button("install")).not.toBeNull());
  expect(request).not.toHaveBeenCalled();
  button("install")!.click();
  await waitFor(() => expect(button("manage")).not.toBeNull());
  hide();
  show();
  await waitFor(() => expect(button("manage")).not.toBeNull());
  expect(button("install")).toBeNull();
  hide();
  show("other");
  await waitFor(() => expect(button("install")).not.toBeNull());
});

it("shows the listing at once and draws nothing without a recommendation", async () => {
  const { client } = createClient(() => new Promise(() => {}));
  const context = createContext(createGateway(client).gateway);
  const official: ClawHubRecommendation = {
    type: "clawhub",
    kind: "plugin",
    id: "ch_official",
    name: "Official plugin",
    official: true,
    installed: false,
  };
  const { host, set } = mountView(
    ChatClawHubCard,
    { recommendation: official },
    { providers: withContext(context) },
  );
  expect(host.querySelector(".chat-clawhub-card")?.getAttribute("aria-busy")).toBe("true");
  expect(host.textContent).toContain(official.name);
  expect(host.querySelector(".plugin-official-badge")).not.toBeNull();
  set({
    recommendation: { ...official, id: "ch_community", name: "Community plugin", official: false },
  });
  await waitFor(() => expect(host.textContent).toContain("Community plugin"));
  expect(host.querySelector(".plugin-official-badge")).toBeNull();
  part(host, "listing")!.click();
  expect(context.navigate).toHaveBeenLastCalledWith("plugins", {
    pathname: "/plugins/ch_community",
    search: "",
  });
  expect(part(host, "install")).toBeNull();
  set({ recommendation: undefined });
  await waitFor(() => expect(host.querySelector(".chat-clawhub-card")).toBeNull());
});

const receipts = Array.from({ length: 4 }, (_, index) => ({
  type: "template_plugin_install",
  pluginId: "community-plugin-" + index,
  packageName: "@community/plugin-" + index,
  displayName: "Community Plugin " + index,
  status: "installed",
  ...(index === 0 ? { official: false } : {}),
})) as unknown as TemplatePluginInstallNotice[];

function mountReceipts(notices: readonly TemplatePluginInstallNotice[]) {
  const { client, request } = createClient(async () => undefined);
  const context = createContext(createGateway(client).gateway);
  const { host } = mountView(
    ChatTemplatePluginCards,
    { notices },
    { providers: withContext(context) },
  );
  const cards = [...host.querySelectorAll<HTMLElement>("[data-template-plugin-id]")];
  return { host, cards, request, context };
}

it("shows the installer receipts, links their packages, and never offers installation", () => {
  const { host, cards, request, context } = mountReceipts(receipts);
  expect(cards.map((card) => card.querySelector(".chat-clawhub-card__name")?.textContent)).toEqual(
    receipts.map((receipt) => receipt.displayName),
  );
  expect(cards.every((card) => card.textContent?.includes("Installed"))).toBe(true);
  expect(host.querySelector(".plugin-official-badge")).toBeNull();
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector(".chat-clawhub-card__icon svg")).not.toBeNull();
  expect(host.querySelectorAll("button")).toHaveLength(4);
  expect(host.textContent).not.toMatch(/Retry|Install now|Add to agent/);
  cards[0]!.querySelector("button")!.click();
  expect(context.navigate).toHaveBeenCalledExactlyOnceWith("plugins", {
    pathname: "/plugins/community/plugin-0",
  });
  expect(request).not.toHaveBeenCalled();
});

it("shows one latest receipt per plugin with error status and badges only explicitly official receipts", () => {
  const { host, cards } = mountReceipts([
    receipts[0]!,
    { ...receipts[0]!, status: "error", error: "Dependency setup failed" },
    { ...receipts[1]!, official: true },
  ]);
  expect(cards).toHaveLength(2);
  expect(cards[0]!.textContent).toContain("Failed");
  expect(cards[0]!.textContent).toContain("Dependency setup failed");
  expect(cards[0]!.textContent).not.toContain("Installed");
  expect(host.querySelectorAll(".plugin-official-badge")).toHaveLength(1);
});
