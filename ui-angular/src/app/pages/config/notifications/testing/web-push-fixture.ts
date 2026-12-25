import type { WebPushSnapshot } from "@ui/app/web-push.ts";
import { onTestFinished, vi } from "vitest";
import {
  installDialogDom,
  nativeDialog,
  openModals,
} from "../../../../shared/dialogs/testing/dialog-dom";
import { flush } from "../../../agents/state/testing/page-root";
import type { ConfigPageProps } from "../../appearance-preferences/config-props";
import { renderAppearancePart } from "../../appearance-preferences/testing/appearance-fixture";
import type { AccountPreferences, DevicePreferences } from "../notification-options";
import { WebPushSection } from "../web-push-section";

export const accountPreferences: AccountPreferences = {
  categories: {
    approvalRequested: true,
    agentFinished: false,
    agentQuestion: false,
    humanMentioned: false,
    scheduledTaskFailed: false,
  },
  detailLevel: "private",
  quietHours: { enabled: false, startMinute: 1320, endMinute: 420, timeZone: "UTC" },
  agentIds: [],
};

/** Test support only. A browser that gets notifications. */
export function webPush(
  user: AccountPreferences = accountPreferences,
  device: DevicePreferences = { enabled: true, label: "phone" },
): WebPushSnapshot {
  return {
    supported: true,
    canManage: true,
    canReadPreferences: true,
    permission: "granted",
    subscription: "registered",
    loading: false,
    preferences: {
      durableIdentity: true,
      user,
      device,
      effective: { ...user, enabled: device.enabled, label: device.label },
    },
  };
}

export const agentCatalog: ConfigPageProps["notificationAgents"] = {
  client: null,
  connected: true,
  agentsList: {
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [
      { id: "main", name: "Assistant" },
      { id: "research", identity: { name: "Research" } },
      { id: "support-eu", name: "Support" },
      { id: "support-us", name: "Support" },
    ],
  },
  agentsLoading: false,
  agentsError: null,
};

export function renderWebPush(overrides: Partial<ConfigPageProps> = {}) {
  const dom = installDialogDom();
  onTestFinished(() => dom.restore());
  const view = renderAppearancePart(WebPushSection, {
    webPush: webPush(),
    notificationAgents: agentCatalog,
    onNotificationAgentsLoad: vi.fn(),
    onWebPushSubscribe: vi.fn(async () => undefined),
    onWebPushUnsubscribe: vi.fn(async () => undefined),
    onWebPushTest: vi.fn(async () => undefined),
    onWebPushSetUserPreferences: vi.fn(async () => undefined),
    onWebPushSetDevicePreferences: vi.fn(async () => undefined),
    ...overrides,
  });
  return { ...view, dom };
}

/** The buttons that open the choice of agents, first the one of the account. */
export const agentTriggers = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLButtonElement>(".notification-agents__trigger"),
];

/** The open dialog, or null. */
export function agentDialog(): HTMLDialogElement | null {
  const host = openModals().at(-1);
  return host ? nativeDialog(host) : null;
}

type Box = HTMLElementTagNameMap["cds-checkbox"];

/** The agents in the dialog, by name and id. */
export function agentBoxes(dialog: ParentNode): Map<string, Box> {
  return new Map(
    [...dialog.querySelectorAll<Box>("cds-checkbox")].map((box) => [
      box.textContent.replace(/\s+/gu, " ").trim(),
      box,
    ]),
  );
}

export function tick(box: Box, checked: boolean): void {
  box.checked = checked;
  box.dispatchEvent(
    new CustomEvent("cds-checkbox-changed", { bubbles: true, detail: { checked } }),
  );
  flush();
}
