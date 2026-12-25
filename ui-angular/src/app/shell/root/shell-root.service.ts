import { computed, DestroyRef, inject, Injectable, linkedSignal, signal } from "@angular/core";
import { isRemoteControlUiIngress } from "@ui/app/remote-ingress.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { I18nService } from "../../core/i18n/i18n.service";
import { APPLICATION_ROUTER } from "../../core/routing/application-router";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { storeSignal } from "../../core/state/store-signal";
import { createLoginConnection } from "./login-connection";
import { selectShellRootView, type ShellRootView } from "./root-view";

/** Decides between the shell, the login page and the documents that need no shell. */
@Injectable({ providedIn: "root" })
export class ShellRootService {
  readonly #runtime = inject(APPLICATION_RUNTIME);
  readonly #gateway = inject(GatewayService);
  readonly #router = inject(APPLICATION_ROUTER);
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #owner = inject(APPLICATION_CONTEXT_OWNER);
  readonly #i18n = inject(I18nService);
  readonly #route = storeSignal(this.#router, () => this.#router.getState(), { equal: Object.is });
  readonly #startedWarm = this.#runtime.warmBoot;
  readonly #startupPending = signal(true);
  readonly #loginPinned = linkedSignal<boolean, boolean>({
    source: this.#gateway.connected,
    computation: (connected, previous) => !connected && (previous?.value ?? false),
  });
  #starting: Promise<boolean> | undefined;
  #destroyed = false;

  readonly view = computed<ShellRootView>(
    () => {
      const { pendingMatches, matches } = this.#route();
      return selectShellRootView({
        focusLocation: this.#runtime.focusLocation,
        documentMode: this.#runtime.documentMode,
        snapshot: this.#gateway.snapshot(),
        connectionRoute: (pendingMatches[0] ?? matches[0])?.routeId === "connection",
        hasStoredDeviceToken: this.#gateway.store.hasStoredDeviceToken?.() ?? false,
        startupPending: this.#startupPending(),
        rosterRetired: this.#startedWarm && !this.#runtime.warmBoot,
        loginPinned: this.#loginPinned(),
        remoteIngress: isRemoteControlUiIngress(),
        gatewayToConfirm: this.#runtime.pendingGatewayConnection !== null,
      });
    },
    // The other fields come from the address of the document, which one view keeps.
    { equal: (previous, next) => previous.kind === next.kind },
  );

  /** For the splash before the shell: a gateway that is still starting says so. */
  readonly startupStatus = computed(() =>
    this.#gateway.phase() === "starting" ? this.#i18n.t("common.gatewayStarting") : null,
  );

  readonly login = createLoginConnection(this.#gateway, () => this.#loginPinned.set(true));

  /** The login page offers the settings only where a saved sign-in can be repaired there. */
  readonly loginOffersSettings = computed(() => {
    this.#gateway.snapshot();
    return this.#gateway.store.hasStoredDeviceToken?.() ?? false;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#destroyed = true;
    });
  }

  openGatewaySettings(): void {
    this.#context.navigate("connection");
  }

  /**
   * Connects the application. Every caller gets the same start, which resolves to false when it
   * failed. Nothing else may call start() of the runtime: that would run its steps again.
   */
  start(): Promise<boolean> {
    return (this.#starting ??= this.#owner
      .startNative()
      .then(() => this.#runtime.start())
      .then(
        () => true,
        (error: unknown) => {
          console.error("[openclaw] application start failed", error);
          return false;
        },
      )
      .finally(() => {
        if (!this.#destroyed) {
          this.#startupPending.set(false);
        }
      }));
  }
}
