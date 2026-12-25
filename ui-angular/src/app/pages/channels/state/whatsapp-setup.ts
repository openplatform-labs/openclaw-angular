import { formatInternationalPhoneNumber } from "@openclaw/normalization-core/phone-presentation";
import { asNullableRecord as asRecord } from "@openclaw/normalization-core/record-coerce";
import { computed, signal } from "@angular/core";
import type { ChannelsPairingRequest } from "@ui/api/types.ts";
import { resolveChannelConfigValue, type ChannelCapability } from "@ui/lib/channels/index.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import type { GatewayPageChange } from "@ui/lib/gateway-page-binding.ts";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import type { ChannelsProps } from "./channel-props";

export function createWhatsAppSetupActions(
  channels: ChannelCapability,
  getWizard: () => ChannelsProps["wizardHost"],
  showMutation: (pending: Promise<void>) => Promise<void>,
  syncDetails: () => void,
) {
  const present = (pending: Promise<void>) => {
    void showMutation(pending).then(syncDetails);
    return pending;
  };
  const controls = {
    onWhatsAppStart: (force: boolean, accountId = getWizard().whatsappAccountId()) =>
      present(channels.startWhatsApp(force, accountId)),
    onWhatsAppWait: () => present(channels.waitWhatsApp(getWizard().whatsappAccountId())),
    onWhatsAppLogout: (accountId: string) => present(channels.logoutWhatsApp(accountId)),
  };
  return {
    controls,
    resume(change: GatewayPageChange, canAdmin: boolean) {
      if (change.initial || !change.becameConnected || change.identityChanged || !canAdmin) {
        return;
      }
      const wizard = getWizard();
      const accountId = wizard.whatsappAccountId();
      if (
        accountId &&
        wizard.state().phase === "done" &&
        channels.state.whatsappLoginConnected !== true
      ) {
        void controls.onWhatsAppStart(false, accountId);
      }
    },
  };
}

const FIRST_MESSAGE_POLL_MS = 2_000;

export function formatPhone(value: unknown): string | null {
  return typeof value === "string" && value
    ? (formatInternationalPhoneNumber(value) ?? value)
    : null;
}

export function whatsAppSetupChat(
  config: Record<string, unknown> | null,
  accountId: string,
): { agentId?: string } | null {
  const dmScope = asRecord(config?.session)?.dmScope;
  if ((dmScope !== undefined && dmScope !== "main") || config?.broadcast) {
    return null;
  }
  let agent: string | undefined;
  for (const entry of Array.isArray(config?.bindings) ? config.bindings : []) {
    const binding = asRecord(entry);
    const match = asRecord(binding?.match);
    if (
      match?.channel !== "whatsapp" ||
      (match.accountId !== "*" && (match.accountId ?? "default") !== accountId)
    ) {
      continue;
    }
    if (
      binding?.type === "acp" ||
      Object.keys(match).some((key) => key !== "channel" && key !== "accountId") ||
      typeof binding?.agentId !== "string" ||
      (agent && agent !== binding.agentId)
    ) {
      return null;
    }
    agent = binding.agentId;
  }
  return { agentId: agent };
}

/**
 * Waits for the first WhatsApp message after linking. Create it in the injection context of the
 * step that shows it. It polls while the account can receive a message and has not received one.
 */
export function createWhatsAppFirstMessage(props: {
  controls: () => ChannelsProps;
  accountId: () => string;
}) {
  const snapshot = () => props.controls().channels.channelsSnapshot;
  const account = computed(() =>
    snapshot()?.channelAccounts.whatsapp?.find((row) => row.accountId === props.accountId()),
  );
  const summary = computed(() =>
    props.accountId() === (snapshot()?.channelDefaultAccountId.whatsapp ?? "default")
      ? asRecord(snapshot()?.channels.whatsapp)
      : undefined,
  );
  const phone = computed(() => formatPhone(asRecord(summary()?.self)?.e164));
  const config = computed(() =>
    resolveEditableSnapshotConfig(props.controls().config.configSnapshot),
  );
  const channel = computed(() => resolveChannelConfigValue(config(), "whatsapp"));
  const selectedConfig = computed(() =>
    asRecord(asRecord(channel()?.accounts)?.[props.accountId()]),
  );
  const separate = computed(
    () => (selectedConfig()?.selfChatMode ?? channel()?.selfChatMode) === false,
  );
  const disabled = computed(
    () => (selectedConfig()?.dmPolicy ?? channel()?.dmPolicy) === "disabled",
  );
  const chat = computed(() => whatsAppSetupChat(config(), props.accountId()));
  const received = computed(() => {
    if (disabled()) {
      return false;
    }
    const selected = account();
    const at = (selected ? asRecord(selected) : summary())?.lastDirectDispatchAt;
    const connectedAt = selected ? selected.lastConnectedAt : summary()?.lastConnectedAt;
    return typeof at === "number" && (typeof connectedAt !== "number" || at >= connectedAt);
  });
  const requests = computed(() =>
    separate()
      ? (props.controls().channels.pairingSnapshot?.requests ?? []).filter(
          (request) => request.channel === "whatsapp" && request.accountId === props.accountId(),
        )
      : [],
  );
  const allowed = signal<string | null>(null);
  const failure = signal<string | null>(null);
  async function allow(request: ChannelsPairingRequest) {
    failure.set(null);
    if (await props.controls().wizardHost.allowWhatsApp(request)) {
      allowed.set(formatPhone(request.senderId) ?? request.senderId);
    } else {
      failure.set(props.controls().channels.pairingError);
    }
  }
  createVisiblePoll(
    FIRST_MESSAGE_POLL_MS,
    () => {
      props.controls().onRefresh(false);
      if (separate()) {
        props.controls().onPairingRefresh();
      }
    },
    { enabled: () => !disabled() && !received() },
  );
  return {
    phone,
    /** WhatsApp runs on its own number, so the sender must be approved first. */
    separate,
    disabled,
    received,
    requests,
    /** The chat that will show the message. Null when routing sends it somewhere else. */
    chat,
    allowed: allowed.asReadonly(),
    failure: failure.asReadonly(),
    allow,
  };
}
