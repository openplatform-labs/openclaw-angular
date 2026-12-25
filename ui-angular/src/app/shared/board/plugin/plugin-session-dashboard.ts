import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import {
  acquireBoardProviderForSession,
  boardExists,
  type BoardProviderLease,
  boardProviderCacheKey,
} from "@ui/lib/board/provider.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { sameScope } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { lazyComponent } from "../../content-views/lazy-component";
import { iconFor } from "../../ui/icons";
import { injectBoardApplication } from "../application";
import type { PluginSessionBoardSource } from "./plugin-session-board";

registerEnglishCatalog(registerPluginManagementEnglish);

type Scope = {
  readonly client: GatewayBrowserClient;
  readonly cacheKey: string;
  readonly presentationScope: object | undefined;
};
type Presentation = {
  readonly scope: Scope | null;
  readonly expanded: boolean;
  readonly initialized: boolean;
  readonly activeTabId: string;
};
type Leased = Pick<PluginSessionBoardSource, "callbacks" | "widgetFrameUrl"> & {
  readonly lease: BoardProviderLease;
};

const boardView = lazyComponent(
  async () => (await import("./plugin-session-board")).PluginSessionBoard,
);

/**
 * The board of a session in the page of a plugin, behind a heading that opens it. It is open from
 * the start when the session has a board. Plugins ask for it with `host.components`.
 *
 * Port of ui/src/plugins/control-ui-dashboard.tsx.
 */
@Component({
  selector: "openclaw-plugin-session-dashboard",
  imports: [ChatImportBoundary, IconDirective, TranslatePipe],
  template: `
    @let state = presentation();
    <section class="plugin-session-dashboard">
      <button
        type="button"
        class="plugin-session-dashboard__toggle"
        [attr.aria-expanded]="state.expanded"
        (click)="toggle()"
      >
        <span class="plugin-session-dashboard__title">
          <svg aria-hidden="true" [appIcon]="icons.board"></svg>
          <span>{{ "pluginUi.dashboardTitle" | t }}</span>
        </span>
        <span class="plugin-session-dashboard__chevron" aria-hidden="true">
          <svg [appIcon]="icons.arrow"></svg>
        </span>
      </button>
      <div class="plugin-session-dashboard__body" [hidden]="!state.expanded">
        <app-chat-import-boundary inline [source]="view" [inputs]="viewInputs()" />
      </div>
      @if (!state.expanded && state.initialized && !board()) {
        <p class="plugin-session-dashboard__collapsed-empty">
          {{ "pluginUi.dashboardEmpty" | t }}
        </p>
      }
    </section>
  `,
  styleUrl: "../styles/plugin-session-dashboard.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSessionDashboard {
  readonly session = input<BoardGetParams | null>(null);
  readonly client = input<GatewayBrowserClient | null>(null);
  readonly connected = input(false);
  readonly canMutate = input(false);
  readonly canGrant = input(false);
  readonly presented = input(true);

  protected readonly view = boardView;
  protected readonly icons = { board: iconFor("kanban"), arrow: iconFor("arrowDown") };
  private readonly application = injectBoardApplication();

  private readonly scope = computed(
    (): Scope | null => {
      this.application.gateway();
      const { context } = this.application;
      const client = this.client();
      const session = this.session();
      return client && session?.sessionKey.trim()
        ? {
            client,
            cacheKey: boardProviderCacheKey(session),
            presentationScope: context ? gatewayPresentationScope(context.gateway) : undefined,
          }
        : null;
    },
    { equal: sameScope },
  );
  private readonly leased = linkedSignal<Scope | null, Leased | null>({
    source: this.scope,
    computation: () => null,
  });
  private readonly provided = ownerSignal(() => this.leased()?.lease.provider, {
    read: (provider) =>
      provider && { snapshot: provider.snapshot$.value, loaded: provider.hasLoadedSnapshot },
    subscribe: (provider, notify) => {
      const stops = [
        provider?.snapshot$.subscribe(notify),
        provider?.loadError$.subscribe(notify),
      ];
      return () => stops.forEach((stop) => stop?.());
    },
  });
  protected readonly presentation = linkedSignal<unknown, Presentation>({
    source: () => [this.scope(), this.provided()],
    computation: (_, previous) => {
      const before = previous?.value;
      const scope = this.scope();
      const provided = this.provided();
      const retained = before !== undefined && before.scope === scope;
      const initialize = provided?.loaded === true && !(retained && before.initialized);
      const tabs = provided?.snapshot.tabs ?? [];
      return {
        scope,
        expanded: initialize ? boardExists(provided.snapshot) : (before?.expanded ?? false),
        initialized: initialize || (retained && before.initialized),
        activeTabId:
          retained && tabs.some(({ tabId }) => tabId === before.activeTabId)
            ? before.activeTabId
            : (tabs[0]?.tabId ?? ""),
      };
    },
  });
  protected readonly board = computed((): PluginSessionBoardSource | null => {
    const leased = this.leased();
    const session = this.session();
    const snapshot = this.provided()?.snapshot;
    return leased && session && snapshot && boardExists(snapshot)
      ? { ...leased, session, snapshot }
      : null;
  });

  protected readonly viewInputs = computed(() => {
    const { activeTabId, expanded } = this.presentation();
    return {
      board: this.board(),
      active: expanded && this.presented(),
      activeTabId,
      canMutate: this.connected() && this.canMutate(),
      canGrant: this.connected() && this.canGrant(),
    };
  });

  constructor() {
    effect((onCleanup) => {
      const scope = this.scope();
      untracked(() => {
        const session = this.session();
        if (!scope || !session) {
          return;
        }
        const lease = acquireBoardProviderForSession(
          session,
          scope.client,
          this.connected(),
          false,
          false,
          this.canMutate(),
          this.canGrant(),
          scope.presentationScope,
        );
        onCleanup(() => lease.release());
        this.leased.set(this.present(lease));
      });
    });
    effect(() => {
      const lease = this.leased()?.lease;
      const client = this.client();
      const connected = this.connected();
      const access = {
        canPinWidgets: false,
        canPinMcpApps: false,
        canMutate: this.canMutate(),
        canGrant: this.canGrant(),
      };
      if (lease && client) {
        untracked(() => lease.update(client, connected, access));
      }
    });
  }

  protected toggle(): void {
    this.presentation.update((state) => ({
      ...state,
      initialized: true,
      expanded: !state.expanded,
    }));
  }

  private present(lease: BoardProviderLease): Leased {
    const { provider } = lease;
    return {
      lease,
      widgetFrameUrl: (name, revision) => provider.widgetFrameUrl(name, revision),
      callbacks: {
        get appViewGeneration() {
          return provider.appViewGeneration;
        },
        applyOps: (ops) => provider.applyOps(ops),
        grant: (name, decision) => provider.grant(name, decision),
        selectTab: (activeTabId) =>
          this.presentation.update((state) => ({ ...state, activeTabId })),
        frameLoadFailed: (name) => provider.refreshWidgetFrame(name),
        widgetAppView: (name, revision) => provider.widgetAppView(name, revision),
        refreshWidgetAppView: (name, revision) => provider.refreshWidgetAppView(name, revision),
      },
    };
  }
}
