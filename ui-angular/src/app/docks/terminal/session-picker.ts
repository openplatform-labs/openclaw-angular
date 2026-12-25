import { computed, DestroyRef, inject, Injector, signal } from "@angular/core";
import type {
  TerminalGatewayClient,
  TerminalSessionInfo,
} from "@ui/components/terminal/terminal-connection.ts";
import type { TerminalSessionListOptions } from "@ui/components/terminal/terminal-panel-session-types.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createAfterRender } from "./after-render";
import type { TerminalSessionTab } from "./renderer";
import {
  observeTerminalRestoreInput,
  type TerminalRestoreInput,
} from "./substitutes/terminal-restore-input";

type SessionRequest = {
  key: number;
  sessions: readonly TerminalSessionInfo[];
  loading: boolean;
};

/**
 * Angular version of ui/src/components/terminal/terminal-session-picker.ts, which lists the
 * terminals that already run on the Gateway. Its state is held in signals, and `loading()` stands
 * for the pending request that the Solid view waits for. Needs an injection context.
 */
export function createTerminalSessionPicker(deps: {
  client: () => TerminalGatewayClient | null;
  available: () => boolean;
  hosted: () => boolean;
  connected: () => boolean;
  initialOpen: () => boolean;
  openingInput: () => TerminalRestoreInput | undefined;
  soleChatShell: () => TerminalSessionTab | undefined;
  standalone: () => boolean;
  presented: () => boolean;
  tabCount: () => number;
  currentSessionIds: () => ReadonlySet<string>;
  list: (options?: TerminalSessionListOptions) => Promise<TerminalSessionInfo[] | null>;
  showError: (error: unknown) => void;
  attach: (sessionId: string, agentOwned: boolean) => Promise<void>;
}) {
  const afterRender = createAfterRender(inject(Injector));
  const open = signal<false | "initial" | "explicit">(false);
  let initialInput: TerminalRestoreInput | undefined;
  function setOpen(next: false | "explicit") {
    initialInput?.stop();
    open.set(next);
  }
  let acceptedSessions: readonly TerminalSessionInfo[] = [];
  const request = signal<SessionRequest>({ key: 0, sessions: acceptedSessions, loading: false });
  const accept = (key: number) => request.set({ key, sessions: acceptedSessions, loading: false });
  let generation = 0;
  let reading = false;
  let discoveredSessionCount: number | undefined;
  let inlineTrigger: HTMLButtonElement | undefined;
  let hostedTrigger: HTMLButtonElement | undefined;
  const trigger = () => (deps.hosted() ? hostedTrigger : inlineTrigger);
  let menu: HTMLElement | undefined;
  let refresh: HTMLButtonElement | undefined;

  async function load(options?: TerminalSessionListOptions) {
    const key = ++generation;
    const client = deps.client();
    if (!client || !deps.available()) {
      reading = false;
      accept(key);
      return;
    }
    const isCurrent = () => key === generation && client === deps.client() && deps.available();
    reading = true;
    const initialShell = open() === "initial" ? deps.soleChatShell() : undefined;
    let restoreFocus = false;
    if (acceptedSessions.length === 0) {
      request.set({ key, sessions: acceptedSessions, loading: true });
    }
    try {
      const result = await deps.list(options);
      if (isCurrent() && result !== null) {
        acceptedSessions = result;
        if (initialShell && open() === "initial") {
          revealInitialShell(initialShell, result, isCurrent);
        }
        reconcileVisibility(result);
      }
    } catch (error) {
      if (isCurrent()) {
        if (open()) {
          dismiss(false);
          restoreFocus = true;
        }
        deps.showError(error);
      }
    }
    if (key === generation) {
      reading = false;
      accept(key);
    }
    if (restoreFocus && isCurrent()) {
      afterRender(() => trigger()?.focus());
    }
  }

  /** The list opened on its own. It gives way when it holds nothing but the shell of the chat. */
  function revealInitialShell(
    shell: TerminalSessionTab,
    result: readonly TerminalSessionInfo[],
    isCurrent: () => boolean,
  ) {
    const [only] = result;
    const reveal =
      result.length === 1 &&
      only?.attached &&
      only.sessionId === shell.gatewaySessionId &&
      deps.soleChatShell() === shell;
    setOpen(reveal ? false : "explicit");
    if (reveal && !initialInput?.interacted) {
      afterRender(() => {
        if (isCurrent() && !open() && deps.presented() && deps.soleChatShell() === shell) {
          shell.controller.terminal.focus();
        }
      });
    }
  }

  function dismiss(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) {
      afterRender(() => trigger()?.focus());
    }
  }

  function hiddenFor(current: readonly TerminalSessionInfo[]) {
    const session = current[0];
    return (
      deps.standalone() &&
      deps.tabCount() <= 1 &&
      current.length === 1 &&
      session !== undefined &&
      deps.currentSessionIds().has(session.sessionId)
    );
  }

  function reconcileVisibility(current = acceptedSessions) {
    if (hiddenFor(current)) {
      dismiss(false);
    }
  }

  function inside(target: EventTarget | null) {
    return target instanceof Node && (target === trigger() || menu?.contains(target));
  }

  let stopPointer: (() => void) | undefined;
  afterRender(() => {
    if (deps.initialOpen()) {
      initialInput = deps.openingInput() ?? observeTerminalRestoreInput(document);
      open.set("initial");
    } else {
      deps.openingInput()?.stop();
    }
    stopPointer = listen(
      document,
      "pointerdown",
      (event) => {
        if (
          !deps.hosted() &&
          open() &&
          !event.composedPath().some((node) => node === trigger() || node === menu)
        ) {
          dismiss(false);
        }
      },
      true,
    );
  });
  inject(DestroyRef).onDestroy(() => {
    generation += 1;
    initialInput?.stop();
    stopPointer?.();
  });

  return {
    get connected() {
      return deps.connected();
    },
    get hosted() {
      return deps.hosted();
    },
    get currentSessionIds() {
      return deps.currentSessionIds();
    },
    open: computed(() => Boolean(open())),
    sessions: computed(() => request().sessions),
    /** The first answer is not here yet. A later refresh keeps the list on screen. */
    loading: computed(() => request().loading),
    requestKey: () => request().key,
    hidden: () => {
      request();
      return hiddenFor(acceptedSessions);
    },
    syncPresentation() {
      const count =
        deps.presented() && (deps.standalone() || open()) ? deps.currentSessionIds().size : 0;
      const changed = count !== discoveredSessionCount;
      discoveredSessionCount = count;
      if (changed && count > 0) {
        void load({ preserveError: true });
      }
      reconcileVisibility();
    },
    /** The view gives its elements, and takes them back with undefined. */
    triggerRef: (element: HTMLButtonElement | undefined) => {
      inlineTrigger = element;
    },
    hostedTriggerRef: (element: HTMLButtonElement | undefined) => {
      hostedTrigger = element;
    },
    menuRef: (element: HTMLElement | undefined) => {
      menu = element;
    },
    refreshRef: (element: HTMLButtonElement | undefined) => {
      refresh = element;
    },
    onToggle() {
      if (open()) {
        dismiss(true);
        return;
      }
      setOpen("explicit");
      void load();
      afterRender(() => {
        if (open()) {
          refresh?.focus();
        }
      });
    },
    onDismiss: dismiss,
    onFocusOut(event: FocusEvent) {
      if (deps.hosted()) {
        return;
      }
      if (inside(event.relatedTarget)) {
        return;
      }
      queueMicrotask(() => {
        if (open() && !inside(document.activeElement)) {
          dismiss(false);
        }
      });
    },
    refresh: load,
    onRefresh() {
      setOpen("explicit");
      void load();
    },
    onDiscover() {
      if (!reading && !open()) {
        void load({ preserveError: true });
      }
    },
    onAttach(sessionId: string, owner: TerminalSessionInfo["owner"]) {
      setOpen(false);
      void deps.attach(sessionId, owner?.startsWith("agent:") === true);
    },
    reset() {
      generation += 1;
      reading = false;
      discoveredSessionCount = undefined;
      setOpen(false);
      acceptedSessions = [];
      accept(generation);
    },
  };
}

export type TerminalSessionPicker = ReturnType<typeof createTerminalSessionPicker>;
