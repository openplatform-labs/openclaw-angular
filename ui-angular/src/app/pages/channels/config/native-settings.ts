import {
  computed,
  DestroyRef,
  EnvironmentInjector,
  inject,
  Injector,
  inputBinding,
  signal,
  untracked,
} from "@angular/core";
import { formatInternationalPhoneNumberForDisplay } from "@openclaw/normalization-core/phone-presentation";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type {
  ControlUiChannelSettingsContext,
  ControlUiChannelSettingsSnapshot,
} from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import {
  fetchWithControlUiAuth,
  readControlUiJsonResponse,
  resolveControlUiAuthCandidates,
} from "@ui/app/control-ui-auth.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { showConfirmDialog } from "@ui/components/confirm-dialog.ts";
import { createChannelCapability, resolveChannelAccounts } from "@ui/lib/channels/index.ts";
import { formatDurationHuman } from "@ui/lib/format-duration.ts";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { linkedChannel } from "@ui/pages/channels/channel-link.ts";
import { configTargetIdFromHash } from "@ui/pages/config/route-data.ts";
import { controlUiSettingsDistributions } from "@ui/plugins/control-ui-settings-distribution.ts";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import {
  attachComponent,
  createControlUiSettingsComponents,
  layoutlessContainer,
  loadPluginStyles,
  mountSettingsFailure,
} from "../../../shared/plugin-host/settings";
import type {
  ChannelSettingsHooks,
  ChannelSettingsPresentation,
  ChannelsProps,
} from "../state/channel-props";
import { ChannelConfig } from "./channel-config";

type Entry = {
  readonly node: HTMLElement;
  readonly abort: AbortController;
  /** Ends with the connection too, while the view stays. */
  transport: AbortController;
  epoch: number;
  readonly identityCurrent: () => boolean;
  update?: (snapshot: ControlUiChannelSettingsSnapshot) => void;
  dispose?: () => void;
  fail: (error: unknown) => void;
};

function channelSettingsPath(channelId: string, accountId: string, path: readonly string[]) {
  const segments = [channelId, accountId, ...path];
  if (!path.length || segments.some((part) => !part || part === "." || part === "..")) {
    throw new Error("Channel Settings requests require account-relative path segments.");
  }
  const encoded = segments.map((part) => encodeURIComponent(part));
  const prefix = `/api/channels/${encoded[0]}/${encoded[1]}/`;
  const url = new URL(`/api/channels/${encoded.join("/")}`, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith(prefix)) {
    throw new Error("Channel Settings request escaped its channel account.");
  }
  return url.pathname;
}

/**
 * The settings views that channel plugins bring along, one for each channel. A view stays while its
 * place comes and goes, and ends with the page, the connection to the gateway or the access.
 */
export function createChannelSettingsPresentation(
  hooks: ChannelSettingsHooks,
): ChannelSettingsPresentation {
  const environment = inject(EnvironmentInjector);
  const injector = inject(Injector);
  const entries = new Map<string, Entry>();
  const slots = new Map<string, HTMLElement>();
  const presented = signal<ReadonlySet<string>>(new Set());
  let disposed = false;

  const has = (channelId: string) =>
    controlUiSettingsDistributions.some((distribution) =>
      distribution.settingsViews.some(
        (view) => view.section === "channels" && view.channelId === channelId,
      ),
    );

  function snapshot(channelId: string): ControlUiChannelSettingsSnapshot {
    const { channels, canAdmin, mutationBusy } = hooks.getProps();
    const application = hooks.getContext();
    const { location } = application.router.getState();
    const status = channels.channelsSnapshot;
    const accounts =
      status?.channelAccounts && Object.hasOwn(status.channelAccounts, channelId)
        ? status.channelAccounts[channelId]
        : undefined;
    return {
      channelId,
      linkedSettingId:
        location.hash && linkedChannel(application, location) === channelId
          ? (configTargetIdFromHash(location.hash) ?? undefined)
          : undefined,
      status: status?.channels[channelId],
      defaultAccountId: status?.channelDefaultAccountId[channelId],
      ...(channelId === "whatsapp"
        ? {
            login: {
              message: channels.whatsappLoginMessage,
              qrDataUrl: channels.whatsappLoginQrDataUrl,
              connected: channels.whatsappLoginConnected,
              busy: mutationBusy?.whatsapp || channels.whatsappBusy,
            },
          }
        : {}),
      accounts: Array.isArray(accounts) ? accounts : [],
      connected: application.gateway.snapshot.phase === "connected",
      canAdmin,
      connectionEpoch: hooks.getConnection().epoch,
      locale: getLocale(),
      presented: slots.has(channelId),
    };
  }

  function retire(channelId: string) {
    const entry = entries.get(channelId);
    entries.delete(channelId);
    if (!entry) {
      return;
    }
    entry.abort.abort();
    entry.transport.abort();
    try {
      entry.dispose?.();
    } finally {
      entry.node.remove();
    }
  }

  /** The generic form of the channel, at a place inside the view of the plugin. */
  function mountConfig(channelId: string, container: HTMLElement, check: () => void): () => void {
    const view = parkedSignal(
      (): ChannelsProps => ({
        ...hooks.getProps(),
        onConfigPatch: (id, path, value) => {
          check();
          hooks.getProps().onConfigPatch(id, path, value);
        },
        onConfigSave: (id) => {
          check();
          hooks.getProps().onConfigSave(id);
        },
        onConfigDiscard: (id) => {
          check();
          hooks.getProps().onConfigDiscard(id);
        },
        onShowAdvancedSettings: (enabled) => {
          check();
          hooks.getProps().onShowAdvancedSettings(enabled);
        },
      }),
      computed(() => presented().has(channelId)),
    );
    const mounted = attachComponent(environment, ChannelConfig, {
      bindings: [inputBinding("channelId", () => channelId), inputBinding("view", view)],
      elementInjector: injector,
    });
    container.append(mounted.element);
    return mounted.remove;
  }

  function ensure(channelId: string): Entry {
    const existing = entries.get(channelId);
    if (existing) {
      return existing;
    }
    const application = hooks.getContext();
    const { gateway, runtimeConfig } = application;
    // The context of a settings page has no plugins.
    const { plugins } = injector.get(APPLICATION_CONTEXT);
    const channels = application.acquireChannels(createChannelCapability);
    const { client } = gateway.snapshot;
    const { canAdmin } = hooks.getProps();
    const entry: Entry = {
      node: layoutlessContainer(),
      abort: new AbortController(),
      transport: new AbortController(),
      epoch: hooks.getConnection().epoch,
      identityCurrent: () => {
        const current = hooks.getContext();
        return (
          !disposed &&
          current === application &&
          current.gateway === gateway &&
          current.runtimeConfig === runtimeConfig &&
          gateway.snapshot.client === client &&
          hooks.getProps().canAdmin === canAdmin
        );
      },
      fail(error) {
        if (entries.get(channelId) !== entry || entry.abort.signal.aborted) {
          return;
        }
        entry.abort.abort();
        entry.transport.abort();
        try {
          entry.dispose?.();
        } catch (failure) {
          plugins.reportError("host", failure);
        }
        entry.update = undefined;
        entry.node.replaceChildren();
        entry.dispose = mountSettingsFailure(
          environment,
          entry.node,
          formatUiError(error, t("channels.config.presentationLoadFailed")),
        );
      },
    };
    entry.node.dataset["pluginSettings"] = "";
    entries.set(channelId, entry);

    const current = () => {
      entry.abort.signal.throwIfAborted();
      if (entries.get(channelId) !== entry || !entry.identityCurrent()) {
        throw new DOMException("Channel Settings presentation has ended", "AbortError");
      }
    };
    /** The connection of an administrator that this action began on. */
    const captureConnection = () => {
      const connection = hooks.getConnection();
      const scope = connection.capture();
      return () =>
        scope !== null &&
        connection.isCurrent(scope) &&
        gateway.snapshot.phase === "connected" &&
        hasOperatorAdminAccess(gateway.snapshot.hello?.auth ?? null);
    };

    async function load() {
      const loaded = await plugins.loadSettingsView(
        { section: "channels", panel: "detail", channelId },
        entry.abort.signal,
      );
      current();
      const stop = listen(
        loaded.signal,
        "abort",
        () => {
          entry.abort.abort();
          entry.transport.abort();
          entry.dispose?.();
          entry.dispose = undefined;
        },
        { once: true },
      );
      const captureAction = () => {
        current();
        const connected = captureConnection();
        const signal = AbortSignal.any([loaded.signal, entry.transport.signal]);
        const assertCurrent = () => {
          signal.throwIfAborted();
          current();
          if (!connected()) {
            throw new DOMException("Channel Settings action has ended", "AbortError");
          }
        };
        assertCurrent();
        return { signal, assertCurrent };
      };
      const logoutAccount = () => {
        const wizardAccountId = hooks.getProps().wizardHost.whatsappAccountId();
        const status = channels.state.channelsSnapshot;
        const accountId = wizardAccountId ?? status?.channelDefaultAccountId.whatsapp ?? "default";
        const account = resolveChannelAccounts(status?.channelAccounts, channelId).find(
          (candidate) => candidate.accountId === accountId,
        );
        if (!account && wizardAccountId !== undefined) {
          return null;
        }
        return {
          accountId,
          linked:
            account?.linked ??
            (wizardAccountId === undefined
              ? asNullableRecord(status?.channels[channelId])?.linked
              : undefined),
        };
      };
      const login: ControlUiChannelSettingsContext["login"] = {
        async start(force) {
          captureAction().assertCurrent();
          await hooks.getProps().onWhatsAppStart(force);
        },
        async wait() {
          captureAction().assertCurrent();
          await hooks.getProps().onWhatsAppWait();
        },
        captureLogout() {
          const { assertCurrent } = captureAction();
          const account = logoutAccount();
          return (
            account && {
              accountId: account.accountId,
              async logout() {
                assertCurrent();
                const latest = logoutAccount();
                if (latest?.accountId === account.accountId && latest.linked === account.linked) {
                  await hooks.getProps().onWhatsAppLogout(account.accountId);
                }
              },
            }
          );
        },
      };
      const context: ControlUiChannelSettingsContext = {
        signal: loaded.signal,
        props: snapshot(channelId),
        components: createControlUiSettingsComponents(environment, loaded.signal, loaded.settings),
        async request(request) {
          current();
          if (request.method !== "PUT" && request.method !== "POST") {
            throw new Error("Unsupported channel Settings method.");
          }
          const connected = captureConnection();
          const signal = AbortSignal.any([loaded.signal, entry.transport.signal, request.signal]);
          const admitted = () => {
            signal.throwIfAborted();
            current();
            return connected();
          };
          if (!admitted()) {
            throw new Error("Channel Settings requires a connected administrator.");
          }
          const authCandidates = resolveControlUiAuthCandidates({
            hello: gateway.snapshot.hello,
            settings: { token: gateway.connection.token },
            password: gateway.connection.password,
          });
          const response = await fetchWithControlUiAuth(
            channelSettingsPath(channelId, request.accountId, request.path),
            {
              method: request.method,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(request.body),
              signal,
            },
            authCandidates,
            admitted,
          );
          const { data, errorMessage } = await readControlUiJsonResponse(response, signal);
          if (!admitted()) {
            throw new DOMException("Channel Settings request has ended", "AbortError");
          }
          return { ok: response.ok, status: response.status, data, errorMessage };
        },
        ...(channelId === "whatsapp" && { login }),
        async confirm({ title, message, confirmLabel, danger }) {
          const { signal, assertCurrent } = captureAction();
          const confirmed = await showConfirmDialog({
            title,
            message,
            confirmLabel,
            danger,
            signal,
          });
          assertCurrent();
          return confirmed;
        },
        formatPhoneNumber: (value) =>
          formatInternationalPhoneNumberForDisplay(value, getLocale()) ?? value,
        formatDuration: formatDurationHuman,
        mountConfig(container) {
          current();
          const stopConfig = mountConfig(channelId, container, current);
          const lifetime = new AbortController();
          listen(loaded.signal, "abort", () => lifetime.abort(), {
            once: true,
            signal: lifetime.signal,
          });
          lifetime.signal.addEventListener("abort", stopConfig, { once: true });
          return () => lifetime.abort();
        },
        async refresh(probe) {
          current();
          if (gateway.snapshot.phase === "connected") {
            await channels.refresh(probe);
          }
        },
        formatRelativeTimestamp,
        formatError: formatUiError,
        formatExternalText: formatUiExternalText,
      };
      loadPluginStyles();
      const mounted = loaded.view.mount(entry.node, context);
      let active = true;
      entry.dispose = () => {
        if (!active) {
          return;
        }
        active = false;
        stop();
        try {
          mounted.dispose();
        } finally {
          loaded.dispose();
        }
      };
      if (loaded.signal.aborted) {
        // It ended while it was mounting, before anybody could dispose of it.
        entry.dispose();
        return;
      }
      current();
      entry.update = mounted.update;
      mounted.update(snapshot(channelId));
    }

    load().catch((error: unknown) => untracked(() => entry.fail(error)));
    return entry;
  }

  function sync() {
    for (const [channelId, entry] of entries) {
      if (!entry.identityCurrent()) {
        retire(channelId);
        continue;
      }
      const props = snapshot(channelId);
      if (entry.epoch !== props.connectionEpoch) {
        entry.transport.abort();
        entry.transport = new AbortController();
        entry.epoch = props.connectionEpoch;
      }
      try {
        entry.update?.(props);
      } catch (error) {
        entry.fail(error);
      }
    }
    for (const [channelId, slot] of slots) {
      const { node } = ensure(channelId);
      if (node.parentNode !== slot) {
        slot.replaceChildren(node);
      }
    }
  }

  function reset(nativeEditor?: string) {
    // The view of a plugin keeps its own draft when the generic one is discarded.
    if (nativeEditor === undefined) {
      [...entries.keys()].forEach(retire);
    }
  }

  function present(channelId: string, shown: boolean) {
    presented.update((channels) => {
      const next = new Set(channels);
      if (shown) {
        next.add(channelId);
      } else {
        next.delete(channelId);
      }
      return next;
    });
  }

  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    slots.clear();
    reset();
  });

  return {
    has,
    sync: () => untracked(sync),
    reset: (nativeEditor) => untracked(() => reset(nativeEditor)),
    attach: (channelId, container) => {
      if (!has(channelId)) {
        return () => {};
      }
      slots.set(channelId, container);
      present(channelId, true);
      untracked(sync);
      return () => {
        if (slots.get(channelId) === container) {
          slots.delete(channelId);
          present(channelId, false);
          entries.get(channelId)?.node.remove();
          untracked(sync);
        }
      };
    },
  };
}
