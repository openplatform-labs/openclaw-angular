import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import type {
  ControlUiSettingsContext,
  ControlUiSettingsSnapshot,
  ControlUiSettingsView,
} from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SettingsPage } from "../../settings-kit/settings-page";
import { InlineAlert } from "../../ui/inline-alert";
import { loadPluginStyles } from "../styles/plugin-styles";
import { layoutlessContainer } from "../view/container";
import { createControlUiSettingsComponents } from "./settings-components";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Where a settings view stands, and what it reads. Another object ends the view. */
export type PluginSettingsSource = {
  readonly placement: ControlUiSettingsView["placement"];
  /** Null while the page shows something else. */
  readonly readSnapshot: () => ControlUiSettingsSnapshot | null;
  readonly subscribe: (listener: () => void) => () => void;
  readonly navigate: ControlUiSettingsContext["navigate"];
  readonly refreshAgents: () => void;
};

type Identity = { readonly client: unknown; readonly key: string };
type Owner = {
  readonly abort: AbortController;
  readonly identity: Identity;
  update?: (snapshot: ControlUiSettingsSnapshot) => void;
  dispose?: () => void;
};

const sameIdentity = (a: Identity, b: Identity) => a.client === b.client && a.key === b.key;

/**
 * The page of a plugin inside our settings, from a bundle that is part of this application. It ends
 * with its agent, memory engine, address, connection or access: after that no call goes through and
 * no late answer reaches it.
 */
@Component({
  selector: "app-plugin-settings-view",
  imports: [InlineAlert, SettingsPage],
  template: `
    @if (error(); as message) {
      <app-settings-page>
        <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
      </app-settings-page>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsView {
  readonly source = input.required<PluginSettingsSource>();

  private readonly application = inject(APPLICATION_CONTEXT);
  private readonly environment = inject(EnvironmentInjector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly error = signal("");

  constructor() {
    effect((onCleanup) => {
      const source = this.source();
      onCleanup(untracked(() => this.present(source)));
    });
  }

  private identity(snapshot: ControlUiSettingsSnapshot): Identity {
    const { gateway } = this.application;
    const { client, hello } = gateway.snapshot;
    return {
      client,
      key: JSON.stringify([
        gatewayPresentationScope(gateway).key,
        hello ? hasOperatorReadAccess(hello.auth ?? null) : null,
        snapshot.agentId,
        snapshot.engine.kind,
        snapshot.engine.id,
        snapshot.advertisedMethods,
        snapshot.routeIntent,
      ]),
    };
  }

  private present(source: PluginSettingsSource): () => void {
    const { application } = this;
    const container = layoutlessContainer();
    container.dataset["pluginSettings"] = "";
    this.host.append(container);
    let active = true;
    let owner: Owner | undefined;
    /** What failed is not tried again with every publication, but with the next connection. */
    let failed: { readonly identity: Identity; readonly epoch: number } | undefined;

    const retire = () => {
      const previous = owner;
      owner = undefined;
      previous?.abort.abort();
      this.error.set("");
      try {
        previous?.dispose?.();
      } catch (error) {
        application.plugins.reportError("host", error);
      } finally {
        container.replaceChildren();
      }
    };
    const fail = (error: unknown, identity: Identity, epoch: number) => {
      retire();
      failed = { identity, epoch };
      this.error.set(formatUiError(error, t("pluginUi.settingsLoadFailed")));
    };

    const load = async (next: Owner) => {
      let lifetime = next.abort.signal;
      const current = () => {
        lifetime.throwIfAborted();
        const snapshot = untracked(source.readSnapshot);
        if (
          !snapshot ||
          !active ||
          owner !== next ||
          !sameIdentity(next.identity, this.identity(snapshot))
        ) {
          throw new Error("This Settings presentation has ended.");
        }
        return snapshot;
      };
      const loaded = await application.plugins.loadSettingsView(source.placement, lifetime);
      lifetime = loaded.signal;
      const context: ControlUiSettingsContext = {
        props: current(),
        signal: lifetime,
        components: createControlUiSettingsComponents(this.environment, lifetime, loaded.settings),
        async request<T>(method: string, params?: unknown) {
          const { connectionEpoch } = current();
          const { client, hello, phase } = application.gateway.snapshot;
          if (!client || phase !== "connected" || !hasOperatorReadAccess(hello?.auth ?? null)) {
            throw new Error("The Gateway is offline or operator access is unavailable.");
          }
          const result = await client.request<T>(method, params);
          if (current().connectionEpoch !== connectionEpoch) {
            throw new Error("The Gateway connection changed before this request completed.");
          }
          return result;
        },
        navigate: (destination) => {
          current();
          source.navigate(destination);
        },
        refreshAgents: () => {
          current();
          source.refreshAgents();
        },
        formatRelativeTimestamp: (timestamp) => {
          current();
          return formatRelativeTimestamp(timestamp);
        },
        formatError: (error) => {
          current();
          return formatUiError(error);
        },
      };
      loadPluginStyles();
      const mounted = loaded.view.mount(container, context);
      next.dispose = () => mounted.dispose();
      if (lifetime.aborted || owner !== next) {
        next.dispose();
        return;
      }
      listen(
        lifetime,
        "abort",
        () => {
          if (owner === next) {
            untracked(retire);
          }
        },
        { once: true },
      );
      next.update = mounted.update;
      mounted.update(current());
    };

    const sync = () => {
      if (!active) {
        return;
      }
      const snapshot = source.readSnapshot();
      if (!snapshot) {
        failed = undefined;
        retire();
        return;
      }
      const identity = this.identity(snapshot);
      if (owner && sameIdentity(owner.identity, identity)) {
        try {
          owner.update?.(snapshot);
        } catch (error) {
          fail(error, identity, snapshot.connectionEpoch);
        }
        return;
      }
      if (
        failed &&
        failed.epoch === snapshot.connectionEpoch &&
        sameIdentity(failed.identity, identity)
      ) {
        return;
      }
      failed = undefined;
      retire();
      const next: Owner = { abort: new AbortController(), identity };
      owner = next;
      load(next).catch((error: unknown) => {
        if (owner === next && !next.abort.signal.aborted) {
          untracked(() => fail(error, identity, snapshot.connectionEpoch));
        }
      });
    };

    const stop = source.subscribe(() => untracked(sync));
    sync();
    return () => {
      active = false;
      stop();
      retire();
      container.remove();
    };
  }
}
