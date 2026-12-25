import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  type Type,
} from "@angular/core";
import { registerConnectionRecoveryEnglish } from "@ui/i18n/locales/en-connection-recovery.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerLoginEnglish } from "@ui/i18n/locales/en-login.ts";
import type { BrowserSignInDialog } from "../../app/core/bootstrap/browser-sign-in";
import { DialogService } from "../../app/core/dialogs/dialog.service";
import { GatewayService } from "../../app/core/gateway/gateway.service";
import { I18nService } from "../../app/core/i18n/i18n.service";
import { TranslatePipe } from "../../app/core/i18n/translate.pipe";
import { CONTROL_UI_BASE_PATH } from "../../app/core/routing/base-path";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { ToastService } from "../../app/core/toasts/toast.service";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import { LazyViewError } from "../../app/shared/ui/lazy-view-error";
import { ConnectingSplash } from "../../app/shared/ui/loading-state";
import type {
  FirstConnectionState,
  FirstConnectionView,
} from "../../app/shell/frame/connection-view";
import { ShellHosts } from "../../app/shell/hosts/shell-hosts.component";
import { SURFACE_VIEWS } from "../../app/shell/hosts/shell-surface.component";
import { FirstConnection } from "../../app/shell/outlet/first-connection.component";
import { LazyPart } from "../../app/shell/outlet/lazy-part";
import { OutletStates } from "../../app/shell/outlet/outlet-states.component";
import type { RouteOutletView } from "../../app/shell/outlet/outlet-view";
import { RouteNotFound } from "../../app/shell/outlet/route-not-found.component";
import type { RouteOutlet } from "../../app/shell/outlet/route-outlet.component";
import { DocumentMessage } from "../../app/shell/root/document-message.component";
import { FocusDashboardChoices } from "../../app/shell/root/focus-dashboard-choices.component";
import { FocusDocumentState } from "../../app/shell/root/focus-document-state.component";
import { FocusDocumentService } from "../../app/shell/root/focus-document.service";
import { RootPart } from "../../app/shell/root/root-part.component";
import { ShellHostsService, type ShellModal } from "../../app/shell/root/shell-hosts.service";
import { ShellRootService } from "../../app/shell/root/shell-root.service";
import { GalleryState } from "../gallery-state";

const STATES: readonly { state: FirstConnectionState; canRetry?: boolean }[] = [
  { state: "connecting" },
  { state: "reconnecting" },
  { state: "offline", canRetry: true },
  { state: "paused" },
  { state: "reload" },
];
const broken = new Error("GET /assets/usage-a1b2c3.js returned 404 (Not Found)");

/** The parts of the outlet that `<app-outlet-states>` reads. */
class PictureOfOutlet {
  readonly reloading = signal(false);
  readonly view;

  constructor(view: RouteOutletView) {
    this.view = signal(view);
  }

  retry(): void {
    this.reloading.update((reloading) => !reloading);
  }
}

const outlet = (view: RouteOutletView) => new PictureOfOutlet(view) as unknown as RouteOutlet;
const failure = (options: { stale?: boolean; hideDetail?: boolean } = {}) => ({
  error: broken,
  stale: false,
  hideDetail: false,
  ...options,
});

/** Stands for the service of the app, which needs a gateway. The questions are the real ones. */
class PictureOfHosts {
  private readonly i18n = inject(I18nService);
  private readonly gateway = signal(false);
  readonly signInState = signal<BrowserSignInDialog | null>(null);
  readonly modals = computed((): ShellModal[] => {
    const t = (key: string, params?: Record<string, string>) =>
      this.i18n.t(`connection.switchGateway.${key}`, params);
    const signIn = this.signInState();
    const host = "gateway.other-team.example:8443";
    return [
      ...(this.gateway()
        ? [
            {
              kind: "gateway" as const,
              key: "gateway",
              confirmation: {
                title: t("title"),
                summary: t("summary"),
                currentLabel: t("current"),
                currentUrl: "wss://gateway.example/openclaw",
                nextLabel: t("next"),
                nextUrl: `wss://${host}/a-rather-long-path/that-wraps-in-a-narrow-window`,
                notes: [
                  t("note", { host }),
                  t("noteToken"),
                  t("noteScoped", { host: "gateway.example" }),
                ],
                confirmLabel: t("confirm", { host }),
                cancelLabel: t("cancel"),
                confirm: () => this.gateway.set(false),
                cancel: () => this.gateway.set(false),
              },
            },
          ]
        : []),
      ...(signIn ? [{ kind: "browser-sign-in" as const, key: "browser-sign-in", signIn }] : []),
    ];
  });

  ask(): void {
    this.gateway.set(true);
  }

  dismiss(): void {
    this.gateway.set(false);
    this.signInState.set(null);
  }

  signIn(): void {
    this.signInState.set({ openedSignIn: true, checking: false, result: undefined });
  }

  checkSignIn(): void {
    this.signInState.set({ openedSignIn: true, checking: true, result: undefined });
  }
}

const loads = signal<"works" | "waits" | "fails">("works");
const whenLoaded = <T>(load: () => Promise<T>) => {
  if (loads() === "works") return load();
  return loads() === "fails" ? Promise.reject(broken) : new Promise<never>(() => undefined);
};

/** The dialogs, toasts and states that surround every page. */
@Component({
  selector: "gallery-hosts",
  imports: [
    ConnectingSplash,
    DocumentMessage,
    FirstConnection,
    FocusDashboardChoices,
    FocusDocumentState,
    GalleryState,
    LazyViewError,
    OutletStates,
    RootPart,
    RouteNotFound,
    ShellHosts,
    ToastHost,
    TranslatePipe,
  ],
  providers: [
    { provide: ShellHostsService, useClass: PictureOfHosts },
    {
      provide: SURFACE_VIEWS,
      useValue: {
        gateway: () =>
          whenLoaded(async () => {
            const file = await import("../../app/shell/hosts/gateway-confirmation-dialog");
            return file.GatewayConfirmationDialog;
          }),
        "browser-sign-in": () =>
          whenLoaded(async () => {
            const file = await import("../../app/shell/hosts/browser-sign-in-dialog");
            return file.BrowserSignInDialogView;
          }),
      },
    },
    { provide: CONTROL_UI_BASE_PATH, useValue: "" },
    {
      provide: FocusDocumentService,
      useValue: {
        offersClose: true,
        close: () => undefined,
        panel: () => ({ kind: "terminal", connecting: false, unavailable: true }),
      },
    },
    { provide: GatewayService, useValue: { snapshot: () => ({ phase: "connected" }) } },
    { provide: ShellRootService, useValue: { startupStatus: () => null } },
    {
      provide: APPLICATION_CONTEXT,
      useValue: {
        basePath: "",
        agents: {
          state: { agentsList: { agents: [{ id: "main", name: "Gardener" }] } },
          subscribe: () => () => undefined,
        },
      },
    },
  ],
  template: `
    <gallery-state label="Dialogs and toasts">
      <p class="buttons">
        <button id="delete" (click)="remove()">Delete a session</button>
        <button id="gateway" (click)="open('works')">Link to another gateway</button>
        <button id="gateway-loading" (click)="open('waits')">… while its code loads</button>
        <button id="gateway-fails" (click)="open('fails')">… when its code is missing</button>
        <button id="sign-in" (click)="signIn({})">Sign-in of a proxy</button>
        <button id="sign-in-required" (click)="signIn({ openedSignIn: true, result: 'sign-in' })">
          … still required
        </button>
        <button id="sign-in-checking" (click)="signIn({ openedSignIn: true, checking: true })">
          … checking
        </button>
        <button id="toast" (click)="toast()">Toast</button>
        <button id="unsupported" (click)="unsupported()">Unsupported browser</button>
        <button id="callback" (click)="callback()">Sign-in callback</button>
      </p>
      <p>{{ outcome() }}</p>
    </gallery-state>

    <gallery-state label="Page area: loading, and loading a conversation">
      <div class="pair">
        <div class="area"><app-outlet-states [outlet]="loading" /></div>
        <div class="area"><app-outlet-states [outlet]="loadingChat" /></div>
      </div>
    </gallery-state>
    <gallery-state label="Page area: the agent starts, and an unknown address">
      <div class="pair">
        <div class="area"><app-outlet-states [outlet]="startup" /></div>
        <div class="area"><app-route-not-found /></div>
      </div>
    </gallery-state>
    <gallery-state label="Page area: the code of the page is missing, and a stale build">
      <div class="pair">
        <div class="area"><app-outlet-states [outlet]="failed" /></div>
        <div class="area"><app-outlet-states [outlet]="stale" /></div>
      </div>
    </gallery-state>
    <gallery-state label="Page area: a stale build that waits, and the data of a page is missing">
      <div class="pair">
        <div class="area"><app-outlet-states [outlet]="reloading" /></div>
        <div class="area">
          <p class="page">The page stays.</p>
          <app-outlet-states [outlet]="inline" />
        </div>
      </div>
    </gallery-state>

    @for (connection of connections(); track connection.state) {
      <gallery-state [label]="'First connection: ' + connection.state">
        <div class="area"><app-first-connection [connection]="connection" /></div>
      </gallery-state>
    }

    <gallery-state label="Before the shell: the gateway starts">
      <div class="area">
        <app-connecting-splash [status]="'common.gatewayStarting' | t" />
      </div>
    </gallery-state>
    <gallery-state label="The code of the shell is missing, also after the person began to write">
      <div class="pair">
        <div class="area"><app-root-part [part]="missingShell" /></div>
        <div class="area">
          <app-connecting-splash composer hasContent [status]="'lazyView.staleTitle' | t">
            <app-lazy-view-error
              stale
              [error]="broken"
              [subtitle]="'lazyView.bootDraftRecovery' | t"
            />
          </app-connecting-splash>
        </div>
      </div>
    </gallery-state>
    <gallery-state label="Documents without a shell">
      <div class="pair">
        <div class="area">
          <app-document-message
            [message]="'login.noAccess' | t"
            [actionLabel]="'login.gatewaySettings' | t"
          />
        </div>
        <div class="area">
          <app-document-message
            [message]="'focus.unsupported' | t"
            [actionLabel]="'common.back' | t"
          />
        </div>
      </div>
    </gallery-state>
    <gallery-state label="Windows of their own: no terminal, and several sessions for a dashboard">
      <div class="pair">
        <div class="area window"><app-focus-document-state /></div>
        <div class="area"><app-focus-dashboard-choices [route]="ambiguous" /></div>
      </div>
    </gallery-state>

    <openclaw-shell-hosts />
    <div class="shell"><openclaw-toast-host /></div>
  `,
  styles: `
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: 0;
    }

    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr));
      gap: var(--space-4);
    }

    .area {
      display: flex;
      flex-direction: column;
      height: 420px;
      overflow: auto;
      border: 1px dashed var(--border);
    }

    .area > :not(app-outlet-states, .page) {
      flex: 1;
    }

    /* What covers a window covers this box here. */
    .window {
      contain: layout;
    }

    .page {
      margin: 0;
      padding: 16px 20px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class HostsSection {
  private readonly dialogs = inject(DialogService);
  private readonly hosts = inject(ShellHostsService) as unknown as PictureOfHosts;
  private readonly toasts = inject(ToastService);
  private readonly i18n = inject(I18nService);

  protected readonly outcome = signal("");
  protected readonly broken = broken;
  protected readonly missingShell = new LazyPart<Type<unknown>>({
    load: () => Promise.reject(broken),
    destroyRef: inject(DestroyRef),
  });
  protected readonly loading = outlet({ kind: "loading", composer: false });
  protected readonly loadingChat = outlet({ kind: "loading", composer: true });
  protected readonly startup = outlet({ kind: "startup" });
  protected readonly failed = outlet({ kind: "error", error: failure() });
  protected readonly stale = outlet({ kind: "error", error: failure({ stale: true }) });
  protected readonly reloading = outlet({ kind: "error", error: failure({ stale: true }) });
  protected readonly inline = outlet({ kind: "page", error: failure() });
  protected readonly connections = computed(() =>
    STATES.map(({ state, canRetry = false }): FirstConnectionView => ({
      state,
      canRetry,
      busy: state === "connecting" || state === "reconnecting",
      title: this.i18n.t(`connection.workspace.${state}.title`),
      description: this.i18n.t(`connection.workspace.${state}.description`),
    })),
  );
  protected readonly ambiguous = {
    kind: "ambiguous" as const,
    shortId: "1234",
    truncated: true,
    face: "dashboard" as const,
    candidates: [
      { idPrefix: "12345678", displayName: "Weekly report", agentId: "main", href: "?a" },
      {
        idPrefix: "12349abc",
        displayName: "Research about gardens in dry places, with a long name",
        agentId: "main",
        href: "?b",
      },
    ],
  };

  constructor() {
    this.i18n.registerEnglish(registerConnectionRecoveryEnglish);
    this.i18n.registerEnglish(registerLoginEnglish);
    this.i18n.registerEnglish(registerSessionNavigationEnglish);
    void this.reloading.retry();
  }

  protected remove(): void {
    void this.dialogs
      .confirm({
        title: "Delete this session?",
        message: "“Weekly report” and its 214 messages are gone then.",
        confirmLabel: "Delete",
        danger: true,
      })
      .then((deleted) => this.outcome.set(deleted ? "Deleted" : "Kept"));
  }

  protected open(result: "works" | "waits" | "fails"): void {
    loads.set(result);
    this.hosts.ask();
  }

  protected signIn(state: Partial<BrowserSignInDialog>): void {
    loads.set("works");
    this.hosts.signInState.set({
      openedSignIn: false,
      checking: false,
      result: undefined,
      ...state,
    });
  }

  protected toast(): void {
    this.toasts.show({
      severity: "success",
      message: "Session archived",
      durationMs: null,
      actionLabel: "Undo",
      onAction: () => this.outcome.set("Undone"),
    });
  }

  /** Both take the place of the whole page. */
  protected async unsupported(): Promise<void> {
    (await import("@ui/app/unsupported-browser.ts")).showUnsupportedBrowser();
  }

  protected async callback(): Promise<void> {
    (await import("@ui/lib/openclaw-id/sign-in-callback.ts")).finishOpenClawIdCallback();
  }
}
