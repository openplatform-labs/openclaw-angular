import {
  afterRenderEffect,
  DestroyRef,
  effect,
  inject,
  Injectable,
  Injector,
  untracked,
} from "@angular/core";
import type {
  ControlUiCommittedPresentation,
  ControlUiReadiness,
} from "@ui/app/control-ui-readiness.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { APPLICATION_ROUTER } from "../../core/routing/application-router";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { storeSignal } from "../../core/state/store-signal";
import { FocusDocumentService } from "./focus-document.service";
import { ShellRegistration, type MountedShell } from "./shell-registration.service";
import { ShellRootService } from "./shell-root.service";

export type ReadinessTerminal = HTMLElement & {
  readonly available?: boolean;
  readonly updateComplete?: Promise<unknown>;
};

/** The element of the login page, and of the terminal of /focus/terminal, while it is rendered. */
export type ReadinessElements = {
  login?(): HTMLElement | undefined;
  terminal?(): ReadinessTerminal | undefined;
};

/**
 * `window.openclawControlUi`, through which automated tests learn when the screen is final. The
 * first read loads it, so the first read returns undefined.
 */
@Injectable({ providedIn: "root" })
export class ReadinessService {
  readonly #runtime = inject(APPLICATION_RUNTIME);
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #router = inject(APPLICATION_ROUTER);
  readonly #gateway = inject(GatewayService);
  readonly #shell = inject(ShellRegistration);
  readonly #root = inject(ShellRootService);
  readonly #focus = inject(FocusDocumentService);
  readonly #injector = inject(Injector);
  #readiness: ControlUiReadiness | undefined;

  /** `host` gets the attribute data-openclaw-ready. */
  connect(
    host: HTMLElement,
    elements: ReadinessElements = {},
    destroyRef = inject(DestroyRef),
  ): void {
    let active = true;
    let loading: Promise<void> | undefined;
    const load = async () => {
      const { ControlUiReadiness } = await import("@ui/app/control-ui-readiness.ts");
      if (active) {
        this.#start(new ControlUiReadiness(host), elements, destroyRef);
      }
    };
    const read = () => {
      if (active && !this.#readiness) {
        loading ??= load().catch((error: unknown) => {
          loading = undefined;
          if (active) {
            console.error("[openclaw] automation readiness could not load", error);
          }
        });
      }
      return this.#readiness?.hook;
    };
    Object.defineProperty(window, "openclawControlUi", { configurable: true, get: read });
    destroyRef.onDestroy(() => {
      active = false;
      this.#readiness?.disconnect();
      this.#readiness = undefined;
      if (Object.getOwnPropertyDescriptor(window, "openclawControlUi")?.get === read) {
        delete window.openclawControlUi;
      }
    });
  }

  /** Call when `login` or `terminal` returns another element than before. */
  invalidate(): void {
    this.#readiness?.invalidate();
  }

  #start(readiness: ControlUiReadiness, elements: ReadinessElements, destroyRef: DestroyRef): void {
    const { config, theme, agentSelection } = this.#runtime;
    const stores = [
      storeSignal(config, () => config.current, { destroyRef }),
      storeSignal(theme, () => theme.settings, { destroyRef }),
      storeSignal(agentSelection, () => agentSelection.state, { destroyRef }),
      storeSignal(this.#router, () => this.#router.getState(), { destroyRef }),
    ];
    this.#readiness = readiness;
    readiness.connect({ context: this.#context, router: this.#router }, async () => {
      await Promise.resolve();
      return this.#presentation(elements);
    });
    const track = () => {
      this.#root.view();
      this.#root.login.state();
      this.#focus.dashboard();
      this.#gateway.snapshot();
      void this.#runtime.pendingGatewayConnection;
      const shell = this.#shell.mounted()?.readiness;
      void [
        shell?.pageSettled,
        shell?.navigationVisible,
        shell?.activeSessionKey,
        shell?.terminalActivationReady,
      ];
      for (const changed of stores) {
        changed();
      }
    };
    const options = { injector: this.#injector };
    const tracking = [
      effect(() => {
        track();
        untracked(() => readiness.invalidateRoot());
      }, options),
      afterRenderEffect(() => {
        track();
        untracked(() => readiness.commitRoot());
      }, options),
    ];
    destroyRef.onDestroy(() => {
      for (const watcher of tracking) {
        watcher.destroy();
      }
    });
  }

  async #presentation(elements: ReadinessElements): Promise<ControlUiCommittedPresentation> {
    const shell = this.#shell.mounted();
    const mounted = shell?.element.isConnected ? shell : null;
    let presentation: ControlUiCommittedPresentation;
    if (this.#runtime.documentMode || this.#runtime.focusLocation) {
      presentation = { kind: "standalone", navigationVisible: false };
    } else if (elements.login?.()?.isConnected) {
      presentation = { kind: "login", navigationVisible: false };
    } else {
      presentation = mounted
        ? await shellPresentation(mounted)
        : { kind: "loading", navigationVisible: false };
    }
    const terminal = elements.terminal?.();
    await terminal?.updateComplete;
    return {
      ...presentation,
      terminalActivationReady: mounted
        ? mounted.readiness?.terminalActivationReady === true
        : terminal?.isConnected === true && terminal.available === true,
    };
  }
}

async function shellPresentation({
  readiness,
  routeOutlet,
}: MountedShell): Promise<ControlUiCommittedPresentation> {
  const navigationVisible = readiness?.navigationVisible === true;
  const loading: ControlUiCommittedPresentation = { kind: "loading", navigationVisible };
  if (!readiness) {
    return loading;
  }
  if (navigationVisible && (await readiness.navigationRendered?.()) === false) {
    return loading;
  }
  if (!routeOutlet || !(await routeOutlet.settlePresentation())) {
    return loading;
  }
  return { kind: "shell", navigationVisible, sessionKey: readiness.activeSessionKey };
}
