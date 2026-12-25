import { type Injector, signal, untracked } from "@angular/core";
import type { ProgressCard, ProgressCardGetParams } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import { resolveControlUiAvatarAuth } from "@ui/app/control-ui-auth.ts";
import type { SidebarSessionHovercardRow } from "@ui/components/app-sidebar-session-types.ts";
import { registryFor } from "@ui/components/overlay-registry.ts";
import { personActivityRouting } from "@ui/components/person-activity-link.ts";
import {
  SESSION_MENU_OPEN_EVENT,
  sessionProgressHoverPlacementForTarget,
  sessionProgressHoverTargetFromEvent,
} from "@ui/components/session-progress-hovercard-target.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  sessionProgressCardsForGateway,
  type SessionProgressCardStore,
} from "@ui/lib/session-progress-cards.ts";
import {
  sessionPullRequestsForGateway,
  type SessionPullRequestSnapshotStore,
} from "@ui/lib/session-pull-requests.ts";
import { parseAgentSessionKey, scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import {
  createPortaledHovercard,
  createPortaledHovercardOwner,
} from "../../floating/portaled-hovercard";
import type { SessionHovercardInput } from "./session-hovercard";
import { mountSessionHovercard, type SessionHovercardFrame } from "./session-hovercard-card";

const OPEN_DELAY_MS = 450;
/** While the user moves over one row after the other. */
const SWEEP_OPEN_DELAY_MS = 80;
const SKIP_DELAY_MS = 300;
const CLOSE_DELAY_MS = 100;
const EXIT_DURATION_MS = 100;
let nextHovercardId = 0;

/** What the card asks of the sidebar on screen. `SidebarOwner` has these methods. */
export type SessionHovercardSidebar = {
  expandedAgentId(): string;
  findSidebarHovercardRowByKey(sessionKey: string): SidebarSessionHovercardRow | undefined;
};

/** The titles of session links: `SessionLinkTitles`. */
export type SessionHovercardTitles = {
  readTitle(sessionKey: string, href: string): string | undefined;
  /** Asks again for a title that could not be read. */
  decorate?(link: HTMLElement): Promise<void>;
};

function sessionMenuOpen(owner: HTMLElement): boolean {
  return [...registryFor(owner.ownerDocument).members.keys()].some(
    (overlay) =>
      overlay.open &&
      owner.contains(overlay.surface) &&
      overlay.surface.closest("openclaw-session-menu, openclaw-catalog-session-menu") !== null,
  );
}

/** Only what the card shows: other changes of a row do not draw it again. */
function rowRevision(row: SidebarSessionHovercardRow | undefined) {
  return row
    ? {
        label: row.label,
        attention: row.attention,
        hasActiveRun: row.hasActiveRun,
        gatewayHasActiveRun: row.gatewayHasActiveRun,
        hasActiveSubagentRun: row.hasActiveSubagentRun,
        lastRunError: row.lastRunError,
        channelAvatarUrl: row.channelAvatarUrl,
        channelPresentation: row.channelPresentation,
        createdActor: row.createdActor,
        participants: row.participants,
        expandedParticipants: row.expandedParticipants,
        participantCount: row.participantCount,
        workContext: row.workContext,
        placementProviderId: row.placementProviderId,
        placementProfileId: row.placementProfileId,
        createdAt: row.createdAt,
        startedAt: row.startedAt,
        updatedAt: row.updatedAt,
        status: row.status,
        endedAt: row.endedAt,
      }
    : null;
}

/**
 * Opens a card beside the sidebar rows and session links in `host`, by mouse or focus. Angular
 * version of ui/src/components/session-progress-hovercard.runtime.tsx. Returns its cleanup.
 */
export function startSessionProgressHovercard(
  host: HTMLElement,
  options: {
    readonly context: ApplicationContext;
    readonly sidebar: () => SessionHovercardSidebar | null | undefined;
    readonly titles: SessionHovercardTitles;
    readonly injector: Injector;
  },
): () => void {
  const { context, titles, injector } = options;
  const { gateway } = context;
  const sidebar = () => untracked(options.sidebar);
  const watchOwner = {};
  const progressCards: SessionProgressCardStore = sessionProgressCardsForGateway(gateway);

  let pullRequests: SessionPullRequestSnapshotStore | null = null;
  let stopPullRequests: (() => void) | undefined;
  let activeTarget: HTMLElement | null = null;
  let activeTrigger: HTMLElement | null = null;
  let activeSession: ProgressCardGetParams | null = null;
  let open = false;
  let delayed = true;
  let animateNextOpen = true;
  let skipDelay: ReturnType<typeof setTimeout> | undefined;
  let lastProgressCard: ProgressCard | null = null;
  let gatewayRevision = 0;
  let renderedRevision: string | null = null;
  let current: SessionHovercardFrame | undefined;
  let updateCard: ((frame: SessionHovercardFrame) => void) | undefined;

  const hovercard = createPortaledHovercardOwner(
    () => close(true),
    CLOSE_DELAY_MS,
    () => close(),
  );
  const activeArtifactKey = () =>
    activeSession
      ? scopedSessionArtifactKey(activeSession.sessionKey, activeSession.agentId)
      : null;
  const isStoredLink = (target: HTMLElement) =>
    target.classList.contains("markdown-session-link--stored");

  const targetObserver = new MutationObserver(() => {
    if (activeTarget && (!host.contains(activeTarget) || sessionMenuOpen(host))) {
      close();
    } else if (open) {
      showCurrent();
    }
  });

  function pointerOver(event: PointerEvent): void {
    if (event.pointerType === "touch" || !globalThis.matchMedia?.("(hover: hover)").matches) {
      return;
    }
    const target = sessionProgressHoverTargetFromEvent(event);
    if (!target || sessionMenuOpen(host)) {
      return;
    }
    const enter = () => {
      activate(target, target, delayed ? OPEN_DELAY_MS : SWEEP_OPEN_DELAY_MS, delayed);
      hovercard.pointerInside = true;
    };
    if (target === activeTarget || !hovercard.deferPointerSwitch(event, target, enter)) {
      enter();
    }
  }

  function pointerOut(event: PointerEvent): void {
    const target = sessionProgressHoverTargetFromEvent(event);
    if (
      target &&
      target === activeTarget &&
      !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))
    ) {
      hovercard.schedulePointerExit(event);
    }
  }

  function focusIn(event: FocusEvent): void {
    if (hovercard.restoringFocus) {
      return;
    }
    const target = sessionProgressHoverTargetFromEvent(event);
    const focused = event.target instanceof HTMLElement ? event.target : null;
    const trigger = target?.matches(".sidebar-recent-session")
      ? focused?.closest<HTMLElement>("a.sidebar-recent-session__link")
      : focused;
    if (!target || !trigger || sessionMenuOpen(host)) {
      return;
    }
    activate(target, trigger, 0, false);
    hovercard.focusInside = true;
  }

  function focusOut(event: FocusEvent): void {
    if (
      !activeTarget ||
      (event.relatedTarget instanceof Node && activeTarget.contains(event.relatedTarget))
    ) {
      return;
    }
    hovercard.focusInside = false;
    hovercard.scheduleClose();
  }

  function activate(
    target: HTMLElement,
    trigger: HTMLElement,
    delay: number,
    animateEntry: boolean,
  ): void {
    const sessionKey = target.dataset["sessionKey"];
    if (!sessionKey) {
      return;
    }
    const agentId =
      parseAgentSessionKey(sessionKey)?.agentId ??
      (target.closest("openclaw-app-sidebar") ? sidebar()?.expandedAgentId() : undefined);
    if (!agentId) {
      return;
    }
    if (
      target === activeTarget &&
      sessionKey === activeSession?.sessionKey &&
      scopedSessionArtifactKey(sessionKey, agentId) === activeArtifactKey()
    ) {
      if (trigger !== activeTrigger) {
        hovercard.reset();
        renderedRevision = null;
        current = undefined;
        activeTrigger = trigger;
        hovercard.markTrigger(trigger);
        if (open) {
          showCurrent();
        } else {
          animateNextOpen = animateEntry;
          hovercard.scheduleOpen(delay, () => loadAndShow(sessionKey));
        }
      }
      return;
    }
    close(delay > 0);
    activeTarget = target;
    activeTrigger = trigger;
    activeSession = { sessionKey, agentId };
    animateNextOpen = animateEntry;
    progressCards.watch(watchOwner, [activeSession]);
    hovercard.markTrigger(trigger);
    targetObserver.observe(host, {
      attributes: true,
      attributeFilter: ["aria-expanded"],
      childList: true,
      subtree: true,
    });
    hovercard.scheduleOpen(delay, () => loadAndShow(sessionKey));
  }

  function loadAndShow(sessionKey: string): void {
    const target = activeTarget;
    const artifactKey = activeArtifactKey();
    const session = activeSession;
    if (target instanceof HTMLAnchorElement && target.dataset["sessionKey"] === sessionKey) {
      const ready = titles.decorate?.(target);
      if (ready && isStoredLink(target)) {
        void ready
          .then(() => {
            if (activeTarget === target) {
              showCurrent();
            }
          })
          .catch(() => undefined);
      }
    }
    if (
      session?.sessionKey !== sessionKey ||
      !artifactKey ||
      !target ||
      sessionMenuOpen(host) ||
      !hovercard.held
    ) {
      return;
    }
    open = true;
    delayed = false;
    clearTimeout(skipDelay);
    stopPullRequests?.();
    pullRequests = sessionPullRequestsForGateway(gateway);
    stopPullRequests = pullRequests.subscribe(refresh);
    pullRequests.watch(watchOwner, [artifactKey], { foreground: true });
    showCurrent();
    void progressCards.load(session).catch(() => undefined);
  }

  function readCurrent(force = false): SessionHovercardFrame | undefined {
    const session = activeSession;
    const sessionKey = session?.sessionKey;
    const artifactKey = activeArtifactKey();
    if (!activeTarget || !session || !sessionKey || !artifactKey || !open) {
      return undefined;
    }
    if (!force && !hovercard.held) {
      return current;
    }
    const row = sidebar()?.findSidebarHovercardRowByKey(sessionKey);
    const title = isStoredLink(activeTarget)
      ? titles.readTitle(sessionKey, activeTarget.dataset["sessionHref"] ?? "")
      : undefined;
    const snapshot = pullRequests?.get(artifactKey);
    const progressCard = progressCards.get(session);
    if (progressCard !== undefined) {
      lastProgressCard = progressCard;
    }
    const revision = JSON.stringify({
      gateway: gatewayRevision,
      title,
      progress: lastProgressCard?.revision ?? null,
      pullRequests: snapshot
        ? {
            branch: snapshot.branch,
            pullRequests: snapshot.pullRequests,
            taskPullRequests: snapshot.taskPullRequests,
            taskPullRequestCount: snapshot.taskPullRequestCount,
            pullRequestCount: snapshot.pullRequestCount,
            status: snapshot.status,
          }
        : null,
      row: rowRevision(row),
    });
    if (current?.revision === revision) {
      return current;
    }
    const input: SessionHovercardInput = {
      row,
      title,
      connected: gateway.snapshot.phase === "connected",
      selfUserId: gateway.snapshot.selfUser?.id,
      avatarAuth: resolveControlUiAvatarAuth({
        hello: gateway.snapshot.hello,
        settings: gateway.connection,
        password: gateway.connection.password,
      }),
      personActivity: personActivityRouting(context, () => close()),
      pullRequests: snapshot,
      progressCard: lastProgressCard,
    };
    return (current = { revision, input, commit: keepFocus() });
  }

  /** The focus stays in the card when new contents replace the focused link. */
  function keepFocus(): SessionHovercardFrame["commit"] {
    const focused =
      hovercard.card?.contains(document.activeElement) &&
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const index = focused ? hovercard.focusables().indexOf(focused) : -1;
    const href = focused instanceof HTMLAnchorElement ? focused.href : null;
    return (card) => {
      if (hovercard.card !== card) {
        return;
      }
      if (!card.querySelector(".session-hovercard")) {
        hovercard.clearCard();
        hovercard.pointerOverCard = false;
        hovercard.cardFocusInside = false;
        return;
      }
      if (focused && !card.contains(document.activeElement)) {
        const focusables = hovercard.focusables();
        const next =
          (href
            ? focusables.find(
                (element) => element instanceof HTMLAnchorElement && element.href === href,
              )
            : undefined) ?? focusables[index];
        if (next) {
          next.focus({ preventScroll: true });
        } else {
          hovercard.cardFocusInside = false;
          hovercard.returnFocus(activeTrigger);
          hovercard.focusInside = document.activeElement === activeTrigger;
        }
      }
      hovercard.position();
    };
  }

  /** A source changed. The card that is on screen follows. */
  function refresh(): void {
    const previous = current;
    const next = readCurrent();
    if (!next || next === previous) {
      return;
    }
    if (hovercard.card) {
      renderedRevision = next.revision;
      updateCard?.(next);
    }
    queueMicrotask(() => {
      if (open && hovercard.held && !hovercard.card) {
        showCurrent();
      }
    });
  }

  function showCurrent(): void {
    const next = readCurrent(true);
    if (!next || renderedRevision === next.revision) {
      return;
    }
    renderedRevision = next.revision;
    if (hovercard.card) {
      updateCard?.(next);
      return;
    }
    const target = activeTarget;
    if (!target) {
      return;
    }
    const animateEntry = animateNextOpen;
    const card = createPortaledHovercard(
      `openclaw-session-progress-hovercard-${++nextHovercardId}`,
      "session-progress-hovercard",
    );
    const isCurrentCard = () => hovercard.card === card;
    animateNextOpen = false;
    if (animateEntry) {
      card.dataset["open"] = "false";
    } else {
      card.dataset["instant"] = "true";
    }
    const stopPointerLeave = listen(card, "pointerleave", hovercard.handleCardPointerLeave);
    let unmount: (() => void) | undefined;
    hovercard.mount(target, card, sessionProgressHoverPlacementForTarget(target), false, () => {
      stopPointerLeave();
      unmount?.();
    });
    if (!isCurrentCard()) {
      return;
    }
    // A closing card keeps its contents: this signal is only its own.
    const frame = signal(next);
    updateCard = (value) => frame.set(value);
    unmount = untracked(() =>
      mountSessionHovercard(card, frame, injector, () => {
        if (isCurrentCard()) {
          hovercard.position();
        }
      }),
    );
    next.commit(card);
    if (!isCurrentCard()) {
      unmount();
      return;
    }
    if (animateEntry) {
      void card.offsetWidth;
      setTimeout(() => {
        if (isCurrentCard() && open) {
          card.dataset["open"] = "true";
        }
      });
    }
  }

  function close(animateExit = false): void {
    const wasOpen = open;
    updateCard = undefined;
    hovercard.reset(animateExit ? EXIT_DURATION_MS : 0);
    open = false;
    animateNextOpen = true;
    lastProgressCard = null;
    renderedRevision = null;
    current = undefined;
    targetObserver.disconnect();
    progressCards.unwatch(watchOwner);
    stopPullRequests?.();
    stopPullRequests = undefined;
    pullRequests?.unwatch(watchOwner);
    pullRequests = null;
    activeTarget = null;
    activeTrigger = null;
    activeSession = null;
    if (wasOpen) {
      clearTimeout(skipDelay);
      skipDelay = setTimeout(() => {
        delayed = true;
      }, SKIP_DELAY_MS);
    }
  }

  const stops = [
    gateway.subscribe(() => {
      gatewayRevision += 1;
      refresh();
    }),
    context.sessions.subscribe(refresh),
    context.agentSelection.subscribe(() => close()),
    progressCards.subscribe(refresh),
    listen(host, "pointerover", pointerOver),
    listen(host, "pointerout", pointerOut),
    listen(host, "focusin", focusIn),
    listen(host, "focusout", focusOut),
    listen(host, "keydown", hovercard.handleTriggerKeyDown),
    listen(host, "click", (event) => {
      if (sessionProgressHoverTargetFromEvent(event)) {
        close();
      }
    }),
    listen(host, SESSION_MENU_OPEN_EVENT, () => close()),
  ];
  return () => {
    stops.forEach((stop) => stop());
    close();
    clearTimeout(skipDelay);
  };
}
