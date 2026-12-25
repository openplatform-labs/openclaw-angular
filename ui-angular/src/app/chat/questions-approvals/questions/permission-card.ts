import { computed, inject, signal, untracked, type Signal } from "@angular/core";
import { coerceErrorMessage } from "@openclaw/normalization-core";
import type { NodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import type { NativeDeviceSettingsCapability } from "@ui/app/native-device-settings.ts";
import { registerChatPermissionsEnglish } from "@ui/i18n/locales/en-chat-permissions.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

registerEnglishCatalog(registerChatPermissionsEnglish);

export interface PermissionCardProps {
  readonly request: NodePermissionRequest;
  /** Sends a message that asks the agent to go on. */
  readonly onRetry?: (message: string) => void;
}

export interface PermissionCardView {
  readonly title: string;
  readonly neededOn: string;
  /** What the user has to do now. */
  readonly guidance: string;
  /** What is left once OpenClaw itself allows it. */
  readonly following: string | undefined;
  /** Undefined on another device: only the app there can grant it. */
  readonly action:
    | { readonly kind: "grant" | "retry"; readonly label: string; readonly disabled: boolean }
    | undefined;
  /** For an alert. */
  readonly error: string | undefined;
}

export interface PermissionCard {
  readonly view: Signal<PermissionCardView>;
  /** Does what the button says. */
  run(): Promise<void>;
}

type State = NodePermissionRequest["state"];

/** The most urgent first. */
const ENTRY_STATES = [
  "stale-grant",
  "restart-required",
  "denied",
  "not-determined",
] as const satisfies readonly State[];

/** Capabilities that OpenClaw switches itself, apart from the operating system. */
const TOGGLES = {
  computerControl: "computerControlEnabled",
  canvas: "canvasEnabled",
  cameraEnabled: "cameraEnabled",
} as const;

function isToggle(id: string): id is keyof typeof TOGGLES {
  return Object.hasOwn(TOGGLES, id);
}

function permissionNames(capabilities: readonly string[]): string {
  return capabilities
    .map((id) => {
      const key = `chat.permissions.capabilities.${id}`;
      const label = t(key);
      return label === key ? id : label;
    })
    .join(", ");
}

/**
 * An access of the operating system that a tool needs. The card asks the native app, and it says
 * that the access is there only when the app reports it. Create it in the injection context of
 * the view. Port of ui/src/pages/chat/components/chat-permission-card.tsx.
 */
export function createPermissionCard(options: {
  props: Signal<PermissionCardProps>;
  /** Null outside of the native app. */
  native?: NativeDeviceSettingsCapability | null;
}): PermissionCard {
  const { props } = options;
  const native =
    options.native === undefined
      ? inject(APPLICATION_CONTEXT, { optional: true })?.nativeDeviceSettings
      : options.native;
  const snapshot = subscribableSignal(
    () => native,
    (settings) => settings.snapshot,
  );
  const busy = signal(false);
  const error = signal<string | undefined>(undefined);

  const local = () =>
    snapshot()?.device.nodeId === props().request.nodeId ? native?.resolvePermission : undefined;
  const entry = (id: string) => snapshot()?.permissions.entries.find((other) => other.id === id);
  const isLocationOff = () => snapshot()?.permissions.location?.mode === "off";

  const remaining = computed(() =>
    props().request.capabilities.filter((id) => {
      if (isToggle(id)) {
        return snapshot()?.capabilities?.[TOGGLES[id]] !== true;
      }
      if (id === "location" && isLocationOff()) {
        return true;
      }
      const permission = entry(id);
      return permission?.status !== "granted" || Boolean(permission.state);
    }),
  );
  const switchedOff = computed(() =>
    remaining().filter(
      (id) =>
        isToggle(id) || (id === "location" && isLocationOff() && entry(id)?.status !== "denied"),
    ),
  );
  const step = computed((): { state: State; capabilities: string[] } => {
    if (local()) {
      if (switchedOff().length > 0) {
        return { state: "disabled-in-openclaw", capabilities: switchedOff() };
      }
      for (const state of ENTRY_STATES) {
        const capabilities = remaining().filter((id) => {
          const permission = entry(id);
          return (
            permission?.state === state ||
            (state === "denied" && permission?.status === "denied") ||
            (state === "not-determined" && permission?.status === "notDetermined")
          );
        });
        if (capabilities.length > 0) {
          return { state, capabilities };
        }
      }
    }
    return { state: props().request.state, capabilities: remaining() };
  });
  const isComplete = computed(() => Boolean(local()) && remaining().length === 0);

  return {
    view: computed(() => {
      const { request, onRetry } = props();
      const { state, capabilities } = step();
      const following =
        local() && state === "disabled-in-openclaw"
          ? remaining().filter((id) => !switchedOff().includes(id))
          : [];
      const complete = isComplete();
      return {
        title: t("chat.permissions.title", { permissions: permissionNames(request.capabilities) }),
        neededOn: t("chat.permissions.neededOn", { node: request.nodeName ?? request.nodeId }),
        guidance: !local()
          ? t("chat.permissions.openApp")
          : t(complete ? "chat.permissions.ready" : `chat.permissions.states.${state}`),
        following:
          following.length > 0
            ? t("chat.permissions.following", { permissions: permissionNames(following) })
            : undefined,
        action: !local()
          ? undefined
          : complete
            ? { kind: "retry", label: t("chat.permissions.tryAgain"), disabled: !onRetry }
            : {
                kind: "grant",
                label: t(`chat.permissions.actions.${state}`, {
                  permissions: permissionNames(capabilities),
                }),
                disabled: busy(),
              },
        error: busy() ? undefined : error(),
      };
    }),
    async run() {
      const resolvePermission = untracked(local);
      const { request, onRetry } = untracked(props);
      if (!resolvePermission || untracked(busy)) {
        return;
      }
      if (untracked(isComplete)) {
        onRetry?.(
          untracked(() =>
            t("chat.permissions.retryMessage", {
              permissions: permissionNames(request.capabilities),
            }),
          ),
        );
        return;
      }
      busy.set(true);
      error.set(undefined);
      try {
        await resolvePermission({ ...request, ...untracked(step) });
      } catch (failure) {
        error.set(coerceErrorMessage(failure));
      } finally {
        busy.set(false);
      }
    },
  };
}
