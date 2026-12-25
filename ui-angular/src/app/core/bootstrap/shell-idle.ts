import {
  effect,
  EnvironmentInjector,
  inject,
  provideAppInitializer,
  untracked,
  type EnvironmentProviders,
} from "@angular/core";
import { isSessionRouteId, routeIdFromPath, type RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createIdleImport } from "@ui/lib/idle-import.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { chatPanesWithin, type ChatPaneElement } from "@ui/pages/chat/chat-pane-elements.ts";
import type { ChatPaneHostElement } from "../../chat/contracts/chat-pane";
import { ShellRegistration, type MountedShell } from "../../shell/root/shell-registration.service";
import { APPLICATION_CONTEXT } from "../runtime/application-context.token";

const INTENT_DELAY_MS = 50;

export type FaviconRuntime = Pick<
  typeof import("@ui/app/control-ui-favicon-status.runtime.ts"),
  "connectControlUiFavicon"
>;

const isHostElement = (pane: ChatPaneElement): pane is ChatPaneHostElement => "runActivity" in pane;

const panesOf = (shell: MountedShell): ChatPaneHostElement[] =>
  chatPanesWithin(shell.element).filter(isHostElement);

function mayLoadAhead(): boolean {
  // Network Information is optional and not in the DOM types of TypeScript.
  const connection: { saveData?: boolean } | undefined = Reflect.get(navigator, "connection");
  return navigator.onLine && !connection?.saveData && document.visibilityState === "visible";
}

/** Loads the page behind a link that the pointer or the focus rests on. */
export function preloadPagesOnIntent(
  shell: MountedShell,
  context: Pick<ApplicationContext, "router" | "gateway" | "basePath" | "preload">,
): () => void {
  const { router, gateway, basePath, preload } = context;
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();

  const openRoute = () => router.getState().matches[0]?.routeId;
  /** The open page has all it needs, so loading ahead does not slow it down. */
  const settled = () => {
    const state = router.getState();
    const routeId = openRoute();
    const panes = panesOf(shell).filter((pane) => pane.presented && pane.visuallyPresented);
    return (
      mayLoadAhead() &&
      gateway.snapshot.phase === "connected" &&
      state.status === "success" &&
      state.pendingMatches.length === 0 &&
      shell.routeOutlet?.presentationSettled === true &&
      (!routeId || !isSessionRouteId(routeId) || panes.length > 0) &&
      panes.every(
        (pane) =>
          !pane.conversationPresented ||
          (pane.transcriptReady && !pane.transcriptLoading && pane.composerReady),
      )
    );
  };
  const forget = (link: Element) => {
    clearTimeout(timers.get(link));
    timers.delete(link);
  };
  const load = (link: Element, routeId: RouteId) => {
    forget(link);
    if (
      link.isConnected &&
      link.hasAttribute("href") &&
      !link.matches('[aria-current="page"], [aria-disabled="true"]') &&
      openRoute() !== routeId &&
      settled()
    ) {
      // The click loads it again and reports what went wrong.
      preload(routeId).catch(() => undefined);
    }
  };
  const onIntent = (event: Event) => {
    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const routeId = link ? routeIdFromPath(link.pathname, basePath) : null;
    if (
      !link ||
      !routeId ||
      (routeId !== "new-session" && !link.matches(".nav-item, .settings-sidebar__item"))
    ) {
      return;
    }
    const related =
      event instanceof MouseEvent || event instanceof FocusEvent ? event.relatedTarget : null;
    if (related instanceof Node && link.contains(related)) {
      return;
    }
    if (event.type === "pointerout" || event.type === "focusout") {
      forget(link);
    } else if (event.type === "touchstart") {
      load(link, routeId);
    } else if (!timers.has(link)) {
      timers.set(
        link,
        setTimeout(() => load(link, routeId), INTENT_DELAY_MS),
      );
    }
  };
  const { element } = shell;
  const stops = [
    listen(element, "pointerover", onIntent),
    listen(element, "pointerout", onIntent),
    listen(element, "focusin", onIntent),
    listen(element, "focusout", onIntent),
    listen(element, "touchstart", onIntent, { passive: true }),
  ];
  return () => {
    stops.forEach((stop) => stop());
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
  };
}

/**
 * The tab icon that shows whether an agent works, waits for an answer or has finished. Its code
 * loads when the browser is idle.
 */
export function connectFavicon(
  shell: MountedShell,
  context: ApplicationContext,
  load: () => Promise<FaviconRuntime> = () =>
    import("@ui/app/control-ui-favicon-status.runtime.ts"),
): () => void {
  const startedAt = Date.now();
  let stop: (() => void) | undefined;
  const runtime = createIdleImport(load, ({ connectControlUiFavicon }) => {
    stop = connectControlUiFavicon(shell.element, context, () => panesOf(shell), startedAt);
  });
  runtime.schedule();
  return () => {
    runtime.dispose();
    stop?.();
  };
}

/** What starts once the shell is on screen and ends with it. */
export function provideShellIdle(): EnvironmentProviders {
  return provideAppInitializer(() => {
    const context = inject(APPLICATION_CONTEXT);
    const { mounted } = inject(ShellRegistration);
    effect(
      (onCleanup) => {
        const shell = mounted();
        if (!shell) return;
        untracked(() => {
          onCleanup(connectFavicon(shell, context));
          onCleanup(preloadPagesOnIntent(shell, context));
        });
      },
      { injector: inject(EnvironmentInjector) },
    );
  });
}
