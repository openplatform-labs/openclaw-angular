import { computed, linkedSignal, signal } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SettingIdentifier } from "../../../shared/settings-kit/row-inputs";
import type { SettingsStatusKind } from "../../../shared/settings-kit/settings-status";
import { createSettledRead } from "../../agents/state/settled-read";
import type { ConfigPageProps } from "../appearance-preferences/config-props";
import type { AccountPreferences, DevicePreferences } from "./notification-options";

registerEnglishCatalog(registerSettingsEnglish);

export type WebPushProps = Pick<
  ConfigPageProps,
  | "connected"
  | "notificationAgents"
  | "onNotificationAgentsLoad"
  | "onWebPushSetDevicePreferences"
  | "onWebPushSetUserPreferences"
  | "onWebPushSubscribe"
  | "onWebPushTest"
  | "onWebPushUnsubscribe"
  | "presentationRetired"
  | "webPush"
>;

type Command = "subscribe" | "unsubscribe" | "test";
type Submission = {
  readonly command?: Command;
  readonly setting?: SettingIdentifier;
  readonly user?: AccountPreferences;
  readonly device?: DevicePreferences;
};
type ReadState = "loading" | "ready" | "failed";

export type WebPushState = ReturnType<typeof createWebPushState>;

/**
 * Notifications of this browser. An edit shows at once and stays until the gateway has answered it;
 * after a refusal the stored value is back. The commands report their failures themselves.
 */
export function createWebPushState(props: () => WebPushProps) {
  const push = computed(() => props().webPush);
  const submissions = signal<readonly Submission[]>([]);

  const settled = createSettledRead(() => push().read);
  /** Another read of what is on the page takes nothing away from it. */
  const read = linkedSignal<ReturnType<typeof settled>, ReadState>({
    source: settled,
    computation: (current, previous) =>
      current.pending
        ? previous?.value === "ready"
          ? "ready"
          : "loading"
        : "error" in current
          ? "failed"
          : "ready",
  });

  const busy = computed(() => submissions().length > 0 || push().loading);
  const registered = computed(() => push().subscription === "registered");
  const subscribed = computed(
    () =>
      registered() || push().subscription === "vapid-mismatch" || push().subscription === "local",
  );
  const locked = computed(() => !push().canManage || !props().connected);
  const writePending = computed(() => busy() || settled().pending);

  const preferences = computed(() => {
    const stored = push().preferences;
    return (
      stored &&
      submissions().reduce(
        (current, { user, device }) => ({
          ...current,
          user: user ?? current.user,
          device: device ?? current.device,
        }),
        stored,
      )
    );
  });

  function submit(submission: Submission, completion: Promise<void>): void {
    submissions.update((current) => [...current, submission]);
    const finish = () =>
      submissions.update((current) => current.filter((entry) => entry !== submission));
    completion.then(finish, finish);
  }

  const statusLabel = computed(() => {
    const { canManage, permission, subscription, supported } = push();
    const key = !supported
      ? "unsupported"
      : subscription === "local"
        ? "localSubscription"
        : !canManage
          ? "unavailable"
          : permission === "denied"
            ? "blocked"
            : registered()
              ? "subscribed"
              : subscription === "vapid-mismatch"
                ? "unavailable"
                : subscription === "unknown"
                  ? "checking"
                  : "ready";
    return t(`configView.notifications.${key}`);
  });
  const statusHint = computed(() => {
    const { canManage, permission, supported } = push();
    const key =
      permission === "denied"
        ? "blockedHint"
        : !supported
          ? null
          : !canManage
            ? props().connected
              ? "gatewayAccessRequired"
              : "gatewayDisconnected"
            : registered()
              ? "testAllBrowsersHint"
              : null;
    return key && t(`configView.notifications.${key}`);
  });
  const statusKind = computed((): SettingsStatusKind => {
    const { canManage, permission, subscription, supported } = push();
    return !supported || !canManage
      ? "muted"
      : permission === "denied" || subscription === "vapid-mismatch"
        ? "danger"
        : registered()
          ? "ok"
          : "accent";
  });

  return {
    push,
    busy,
    registered,
    subscribed,
    statusLabel,
    statusHint,
    statusKind,
    read: read.asReadonly(),
    preferences,
    /** No permission or no connection: nothing here can be changed. */
    locked,
    writePending,
    actionsShown: computed(
      () =>
        push().supported && push().permission !== "denied" && (push().canManage || subscribed()),
    ),
    running: (command: Command) => submissions().some((entry) => entry.command === command),
    /** What a row of the preferences binds: the row being saved keeps the focus, the others wait. */
    row(setting: SettingIdentifier) {
      const saving = submissions().some((entry) => entry.setting === setting);
      return {
        status: saving ? ("saving" as const) : null,
        disabled: locked() || (writePending() && !saving),
      };
    },
    agents: computed(() => ({
      catalog: props().notificationAgents,
      load: props().onNotificationAgentsLoad,
      scope: props().presentationRetired(),
      submissions: push().agentSelections,
    })),
    inheritedAgentIds: computed(() => {
      const selection = push().agentSelections?.user;
      return selection?.state === "pending" ? selection.agentIds : preferences()?.user.agentIds;
    }),
    subscribe: () => submit({ command: "subscribe" }, props().onWebPushSubscribe()),
    unsubscribe: () => submit({ command: "unsubscribe" }, props().onWebPushUnsubscribe()),
    test: () => submit({ command: "test" }, props().onWebPushTest()),
    saveAccount(setting: SettingIdentifier, change: Partial<AccountPreferences>): void {
      const current = preferences()?.user;
      if (current) {
        const user = { ...current, ...change };
        submit({ setting, user }, props().onWebPushSetUserPreferences(user));
      }
    },
    saveDevice(setting: SettingIdentifier, change: Partial<DevicePreferences>): void {
      const current = preferences()?.device;
      if (current) {
        const device = { ...current, ...change };
        submit({ setting, device }, props().onWebPushSetDevicePreferences(device));
      }
    },
    saveAccountAgents(ids: string[] | undefined): Promise<void> | void {
      const current = preferences()?.user;
      return (
        current &&
        props().onWebPushSetUserPreferences({ ...current, agentIds: ids ?? [] }, "agentIds")
      );
    },
    saveDeviceAgents(agentIds: string[] | undefined): Promise<void> | void {
      const current = preferences()?.device;
      return current && props().onWebPushSetDevicePreferences({ ...current, agentIds }, "agentIds");
    },
  };
}
