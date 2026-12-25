import { ApplicationRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChannelsPairingListResult, ChannelsStatusSnapshot } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { type ChannelCapability, createChannelCapability } from "@ui/lib/channels/index.ts";
import { createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { afterEach, beforeEach, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { ChannelsView } from "../hub/channels-view";
import { type ChannelsProps, NO_NATIVE_CHANNEL_SETTINGS } from "../state/channel-props";

export function channelSnapshot(
  channels: ChannelsStatusSnapshot["channels"] = {},
  overrides: Partial<ChannelsStatusSnapshot> = {},
): ChannelsStatusSnapshot {
  return {
    ts: 1,
    channelOrder: Object.keys(channels),
    channelLabels: Object.fromEntries(Object.keys(channels).map((id) => [id, id])),
    channels,
    channelAccounts: {},
    channelDefaultAccountId: {},
    ...overrides,
  };
}

export type ChannelsViewOverrides = Partial<
  Omit<ChannelsProps, "channels" | "config" | "presentation" | "wizardHost">
> & {
  channels?: Partial<ChannelsProps["channels"]>;
  config?: Partial<ChannelsProps["config"]>;
  presentation?: Partial<ChannelsProps["presentation"]>;
  wizardHost?: Partial<ChannelsProps["wizardHost"]>;
};

function createChannelsState(
  snapshot: ChannelsStatusSnapshot | null,
  pairingSnapshot: ChannelsPairingListResult | null,
  overrides: Partial<ChannelCapability["state"]> = {},
): ChannelCapability["state"] {
  const channels = createChannelCapability(createApplicationGateway().gateway);
  const state = {
    ...channels.state,
    connected: true,
    channelsSnapshot: snapshot,
    pairingSnapshot,
    ...overrides,
  };
  channels.dispose();
  return state;
}

export function createChannelsViewProps(
  snapshot: ChannelsStatusSnapshot | null,
  pairingSnapshot: ChannelsPairingListResult | null,
  overrides: ChannelsViewOverrides = {},
): ChannelsProps {
  const { channels, config, presentation, wizardHost, ...props } = overrides;
  return {
    channels: createChannelsState(snapshot, pairingSnapshot, channels),
    config: { ...createInitialConfigState(), ...config },
    configEdits: {},
    savingChannel: null,
    savedChannel: null,
    saveFeedback: null,
    presentation: {
      pluginCatalog: null,
      pluginIconUrls: {},
      details: NO_NATIVE_CHANNEL_SETTINGS,
      ...presentation,
    },
    wizardHost: {
      state: () => ({ phase: "idle" }),
      draft: signal({ multiselect: [], textValue: "", secretVisible: false }),
      setTextValue: () => {},
      blockedByDirtyConfig: signal(false),
      whatsappAccountId: () => undefined,
      startSetup: () => {},
      toggleMultiselect: () => {},
      toggleSecretVisibility: () => {},
      answer: () => {},
      close: () => {},
      allowWhatsApp: async () => true,
      openWhatsAppChat: () => {},
      ...wizardHost,
    },
    pairingChannelFilter: null,
    pairingAccountFilter: null,
    pairingPrompt: null,
    pairingNotice: null,
    canManagePairing: true,
    canAdmin: true,
    pairingLinkTargets: null,
    showAdvancedSettings: false,
    selectedChannel: null,
    onShowDetail: () => {},
    onCloseDetail: () => {},
    onStartSetup: () => {},
    onRefresh: () => {},
    onPairingRefresh: () => {},
    onPairingRoot: () => {},
    onPairingFilterChange: () => {},
    onPairingReviewAccount: () => {},
    onPairingApprove: () => {},
    onPairingDismiss: () => {},
    onPairingPromptChange: () => {},
    onPairingPromptCancel: () => {},
    onPairingPromptConfirm: () => {},
    onWhatsAppStart: () => {},
    onWhatsAppWait: () => {},
    onWhatsAppLogout: () => {},
    onShowAdvancedSettings: () => {},
    onConfigPatch: () => {},
    onConfigSave: () => {},
    onConfigDiscard: () => {},
    onConfigConflict: () => {},
    ...props,
  };
}

let dom: ReturnType<typeof installDialogDom>;

/** Call it at the top of a spec that renders the page. */
export function setupChannelsDom(): void {
  beforeEach(async () => {
    await i18n.setLocale("en");
    dom = installDialogDom();
  });
  afterEach(() => dom.restore());
}

/**
 * Shows the page with these props. `update` replaces some of them, as the state of the page does with
 * every change: the object is new, what is in it may be the same.
 */
export async function renderChannels(initial: ChannelsProps) {
  let props = initial;
  const fixture = TestBed.createComponent(ChannelsView);
  const root = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    TestBed.inject(ApplicationRef).tick();
    await vi.dynamicImportSettled();
    await fixture.whenStable();
    // The elements of the dialogs are found once they have opened.
    await dom.completeFrames();
    await fixture.whenStable();
  };
  fixture.componentRef.setInput("view", props);
  document.body.append(root);
  fixture.autoDetectChanges();
  await settle();
  return {
    root,
    settle,
    props: () => props,
    async update(patch: Partial<ChannelsProps> = {}) {
      props = { ...props, ...patch };
      fixture.componentRef.setInput("view", props);
      await settle();
    },
    destroy: () => fixture.destroy(),
  };
}

export const text = (root: ParentNode, selector: string) =>
  root.querySelector(selector)?.textContent?.trim();
export const texts = (root: ParentNode, selector: string) =>
  Array.from(root.querySelectorAll(selector), (node) => node.textContent?.trim());
export const required = <T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
): T => {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}.`);
  return element;
};
