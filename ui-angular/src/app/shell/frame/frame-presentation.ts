import { signal } from "@angular/core";
import type { ShellRouteState } from "@ui/app/app-host-route-state.ts";
import type { ShellView } from "@ui/app/app-shell-view-state.ts";
import { readNativeHistoryState, type NativeHistoryState } from "@ui/app/native-web-chrome.ts";
import {
  NAVIGATION_AUTO_COLLAPSE_IDLE,
  type NavigationAutoCollapse,
} from "@ui/app/navigation-auto-collapse.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";

const RECOVERY_SHOWN_MS = 2_000;
const FLAG_SHOWN_MS = 4_000;

/**
 * The state behind ui/src/app/app-shell-presentation.ts on Angular signals. The owner classes of
 * ui/src assign plain properties and then read the drawn result after `updateComplete`.
 */
export abstract class FramePresentation {
  mobileGatewayStatus: GatewayStatusProps | null = null;
  /** The connection came back a moment ago. */
  connectionRecovery = false;
  /** The status next to a collapsed navigation, for a few seconds after a change. */
  connectionFlagVisible = false;
  #connectionKind: GatewayStatusProps["kind"] | undefined;
  #recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  #flagTimer: ReturnType<typeof setTimeout> | undefined;

  readonly #shellRevision = signal(0);
  readonly #navigationRevision = signal(0);
  readonly #viewportRevision = signal(0);
  readonly shellRevision = this.#shellRevision.asReadonly();
  readonly navigationRevision = this.#navigationRevision.asReadonly();
  readonly viewportRevision = this.#viewportRevision.asReadonly();

  readonly #nativeHistoryState = signal(readNativeHistoryState());
  readonly nativeHistoryState = this.#nativeHistoryState.asReadonly();
  readonly #settingsSearchQuery = signal("");

  #navDrawerOpen = false;
  #desktopNavigationExpanded = false;
  #navigationAutoCollapse = NAVIGATION_AUTO_COLLAPSE_IDLE;
  #activeSessionKey = "";
  #routeState: ShellRouteState = {};

  /** Until the shell connects, which draws everything anew. */
  #suspended = true;
  #shellCommitPending = false;
  #committed: Promise<boolean> = Promise.resolve(true);
  #resolveCommitted: ((committed: boolean) => void) | undefined;

  protected abstract afterCommit(view: ShellView): void;
  /** Only the drawer changed. */
  protected abstract afterNavigationCommit(view: ShellView): void;

  get navDrawerOpen(): boolean {
    return this.#navDrawerOpen;
  }
  set navDrawerOpen(value: boolean) {
    if (this.#navDrawerOpen === value) {
      return;
    }
    this.#navDrawerOpen = value;
    if (!this.#suspended) {
      this.#requestCommit();
      this.#navigationRevision.update((revision) => revision + 1);
    }
  }

  /** Shown on a wide window although the setting keeps it collapsed: its drawer was open. */
  get desktopNavigationExpanded(): boolean {
    return this.#desktopNavigationExpanded;
  }
  set desktopNavigationExpanded(value: boolean) {
    if (this.#desktopNavigationExpanded !== value) {
      this.#desktopNavigationExpanded = value;
      this.invalidate();
    }
  }

  get navigationAutoCollapse(): NavigationAutoCollapse {
    return this.#navigationAutoCollapse;
  }
  set navigationAutoCollapse(value: NavigationAutoCollapse) {
    const { collapsed } = this.#navigationAutoCollapse;
    this.#navigationAutoCollapse = value;
    if (collapsed !== value.collapsed) {
      this.invalidate();
    }
  }

  get activeSessionKey(): string {
    return this.#activeSessionKey;
  }
  set activeSessionKey(value: string) {
    if (this.#activeSessionKey !== value) {
      this.#activeSessionKey = value;
      this.invalidate();
    }
  }

  get routeState(): ShellRouteState {
    return this.#routeState;
  }
  set routeState(value: ShellRouteState) {
    if (this.#routeState !== value) {
      this.#routeState = value;
      this.invalidate();
    }
  }

  get settingsSearchQuery(): string {
    return this.#settingsSearchQuery();
  }
  set settingsSearchQuery(value: string) {
    this.#settingsSearchQuery.set(value);
  }

  setNativeHistoryState(state: NativeHistoryState): void {
    this.#nativeHistoryState.set(state);
  }

  /** Resolves once the current state is drawn. False when the shell left before. */
  get updateComplete(): Promise<boolean> {
    return this.#committed;
  }

  invalidate(): void {
    if (this.#suspended) {
      return;
    }
    this.#shellCommitPending = true;
    this.#requestCommit();
    this.#shellRevision.update((revision) => revision + 1);
  }

  /** `sessionOnly`: the window changed on a session route, which lays itself out. */
  invalidateViewport(sessionOnly: boolean): void {
    if (!sessionOnly) {
      this.invalidate();
    } else if (!this.#suspended) {
      this.#requestCommit();
      this.#viewportRevision.update((revision) => revision + 1);
    }
  }

  protected trackRevisions(): void {
    this.#shellRevision();
    this.#viewportRevision();
  }

  /** Call it once the DOM shows `view`. */
  protected commitRendered(view: ShellView): void {
    if (this.#suspended || !this.#resolveCommitted) {
      return;
    }
    const complete = this.#shellCommitPending;
    this.#shellCommitPending = false;
    const resolve = this.#resolveCommitted;
    this.#resolveCommitted = undefined;
    this.#committed = Promise.resolve(true);
    resolve(true);
    if (complete) {
      this.afterCommit(view);
    } else {
      this.afterNavigationCommit(view);
    }
  }

  protected resumePresentation(): void {
    this.#suspended = false;
    this.invalidate();
  }

  protected suspendPresentation(): void {
    this.#suspended = true;
    this.#resolveCommitted?.(false);
    this.#resolveCommitted = undefined;
    this.#committed = Promise.resolve(false);
  }

  protected syncConnectionFeedback(kind: GatewayStatusProps["kind"]): void {
    if (kind === this.#connectionKind) {
      return;
    }
    const previous = this.#connectionKind;
    const recoveryShown = this.connectionRecovery;
    const flagShown = this.connectionFlagVisible;
    this.#clearFeedbackTimers();
    this.#connectionKind = kind;
    this.connectionRecovery = kind === "connected" && previous != null && previous !== "connected";
    this.connectionFlagVisible = Boolean(kind && (kind !== "connected" || this.connectionRecovery));
    if (this.connectionRecovery) {
      this.#recoveryTimer = setTimeout(() => {
        this.connectionRecovery = false;
        this.invalidate();
      }, RECOVERY_SHOWN_MS);
    }
    if (this.connectionFlagVisible) {
      this.#flagTimer = setTimeout(() => {
        this.connectionFlagVisible = false;
        this.invalidate();
      }, FLAG_SHOWN_MS);
    }
    if (recoveryShown !== this.connectionRecovery || flagShown !== this.connectionFlagVisible) {
      this.invalidate();
    }
  }

  protected resetPresentation(): void {
    this.#clearFeedbackTimers();
    this.#connectionKind = undefined;
    this.connectionRecovery = false;
    this.connectionFlagVisible = false;
    this.mobileGatewayStatus = null;
    this.navDrawerOpen = false;
    this.desktopNavigationExpanded = false;
    this.navigationAutoCollapse = NAVIGATION_AUTO_COLLAPSE_IDLE;
    this.activeSessionKey = "";
    this.settingsSearchQuery = "";
  }

  #requestCommit(): void {
    if (!this.#resolveCommitted) {
      const { promise, resolve } = Promise.withResolvers<boolean>();
      this.#committed = promise;
      this.#resolveCommitted = resolve;
    }
  }

  #clearFeedbackTimers(): void {
    clearTimeout(this.#recoveryTimer);
    clearTimeout(this.#flagTimer);
  }
}
