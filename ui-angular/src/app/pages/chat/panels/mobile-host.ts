import { computed, DestroyRef, inject, linkedSignal, signal, untracked } from "@angular/core";
import { shellViewport } from "@ui/app/shell-viewport.ts";
import type { ChatMobileHost } from "@ui/pages/chat/chat-mobile-host.ts";
import type { SidebarLayout } from "@ui/pages/chat/sidebar-layout-types.ts";
import { sidebarMainPanel } from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneMobileDestination, PaneMobileHost } from "../../../chat/contracts";
import type { PanelScope } from "./panel-scope";
import type { ReviewReturn } from "./review-return";

type MobileSheet = {
  /** Undefined until the user or the pane opened or closed it. */
  readonly open: boolean | undefined;
  readonly exiting: boolean;
  /** Hidden while the user writes, so that the keyboard does not cover the conversation. */
  readonly suspended: boolean;
  readonly mode: ChatMobileHost["mode"];
  readonly height: number | undefined;
  readonly sheetHeight: number | undefined;
  readonly reservedHeight: number;
  readonly destination: PaneMobileDestination;
  /** Where the sheet returns to after a transient destination. */
  readonly persistentDestination: PaneMobileDestination;
  readonly source: HTMLElement | undefined;
  readonly composerEditing: boolean;
  readonly recovery: ViewportRecovery | undefined;
};

/** The viewport to wait for before a suspended sheet comes back. */
type ViewportRecovery = {
  readonly width: number;
  readonly height: number;
  readonly reduced: boolean;
};

const PANELS: PaneMobileDestination = { area: "panels" };

const CLOSED: MobileSheet = {
  open: undefined,
  exiting: false,
  suspended: false,
  mode: "dock",
  height: undefined,
  sheetHeight: undefined,
  reservedHeight: 0,
  destination: PANELS,
  persistentDestination: PANELS,
  source: undefined,
  composerEditing: false,
  recovery: undefined,
};

/** The sheet of the phone layout: where it is, how high, and what it shows, per conversation. */
export function createMobileHost(
  scope: PanelScope,
  ports: {
    review: ReviewReturn;
    /** The open list of versions may have changed. */
    renewVersions: () => void;
  },
) {
  const { core, inputs, usesMobileHost } = scope;
  const forgotten = signal(0);
  const owner = computed(() => `${forgotten()}:${scope.conversation()}`);
  const sheet = linkedSignal<string, MobileSheet>({ source: owner, computation: () => CLOSED });
  const detailsMount = signal<HTMLElement | null>(null);
  // One function for good: the region sets the mount again whenever it changes.
  const setDetailsMount = (element: HTMLElement | null) => detailsMount.set(element);
  const keyboardVisible = signal(shellViewport.snapshot?.keyboardVisible);
  let exitTimer: ReturnType<typeof setTimeout> | undefined;

  const read = () => untracked(sheet);
  const patch = (next: Partial<MobileSheet>) => sheet.update((value) => ({ ...value, ...next }));
  const cancelExit = () => {
    clearTimeout(exitTimer);
    exitTimer = undefined;
    if (read().exiting) {
      patch({ exiting: false });
    }
  };

  const finishClose = () => {
    cancelExit();
    const { destination, persistentDestination } = read();
    patch({
      sheetHeight: undefined,
      destination: destination.transient ? persistentDestination : destination,
    });
    ports.renewVersions();
  };

  const exitDuration = () => {
    const region = untracked(scope.region)?.element;
    if (!region || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return 0;
    }
    const duration = getComputedStyle(region).getPropertyValue("--motion-sheet-duration").trim();
    const value = Number.parseFloat(duration) || 0;
    return duration.endsWith("ms") ? value : value * 1000;
  };

  const close = (shown: boolean) => {
    const { open, suspended, source, destination } = read();
    const exitMs = (open ?? shown) && !suspended ? exitDuration() : 0;
    cancelExit();
    patch({ open: false, reservedHeight: 0 });
    const active = source?.ownerDocument.activeElement;
    if (
      source?.isConnected &&
      (destination.slot !== "link-reader" ||
        active === source ||
        active?.closest(".chat-mobile-host")?.closest("openclaw-chat-pane") === core.element)
    ) {
      source.focus({ preventScroll: true });
    }
    if (exitMs <= 0) {
      finishClose();
      return;
    }
    patch({ exiting: true });
    const closedOwner = untracked(owner);
    exitTimer = setTimeout(() => {
      exitTimer = undefined;
      if (untracked(owner) === closedOwner) {
        finishClose();
      }
    }, exitMs);
  };

  const navigate = (destination: PaneMobileDestination, source?: HTMLElement) => {
    if (!untracked(usesMobileHost)) {
      return;
    }
    if (destination.area === "details") {
      core.requestSessionDetails();
    }
    const previous = read();
    cancelExit();
    patch({
      open: true,
      suspended: false,
      recovery: undefined,
      destination,
      persistentDestination: destination.transient ? previous.persistentDestination : destination,
      sheetHeight:
        destination.page?.key === previous.destination.page?.key ? previous.sheetHeight : undefined,
      source: source ?? previous.source,
    });
    const mount = untracked(detailsMount);
    if (destination.area === "details" && !destination.page && mount) {
      mount.scrollTop = 0;
    }
    ports.renewVersions();
  };

  const back = () => {
    const { slot, backTo } = read().destination;
    if (backTo) {
      const source = slot === "detail" ? ports.review.take() : undefined;
      navigate(backTo);
      ports.review.restore(source);
    }
  };

  const toggleExpanded = (visibleDockHeight: number) => {
    const { destination, mode } = read();
    if (destination.page?.expandable !== false) {
      patch(
        mode === "dock"
          ? { mode: "expanded", reservedHeight: visibleDockHeight, height: undefined }
          : { mode: "dock", reservedHeight: 0, height: undefined },
      );
    }
  };

  const resize: ChatMobileHost["resize"] = (height, mode, reservedHeight) =>
    patch(
      read().destination.page?.presentation === "sheet"
        ? { sheetHeight: height }
        : { height, mode, reservedHeight },
    );

  const recoveryFor = (viewport: NonNullable<typeof shellViewport.snapshot>): ViewportRecovery => ({
    width: viewport.width,
    height: viewport.keyboardVisible
      ? Math.max(viewport.layoutHeight, viewport.focusHeight ?? 0)
      : viewport.height,
    reduced: viewport.keyboardVisible,
  });

  const viewportChanged = () => {
    const viewport = shellViewport.snapshot;
    const { suspended, recovery, composerEditing } = read();
    if (viewport?.nativeScale && recovery && suspended) {
      if (viewport.width !== recovery.width) {
        patch({
          recovery: viewport.keyboardVisible ? recoveryFor(viewport) : undefined,
          suspended: viewport.keyboardVisible,
        });
      } else if (viewport.height < recovery.height - 1) {
        patch({ recovery: { ...recovery, reduced: true } });
      } else if (recovery.reduced || !composerEditing) {
        patch({ recovery: undefined, suspended: false });
      }
    }
    if (suspended !== read().suspended) {
      ports.renewVersions();
    }
    keyboardVisible.set(viewport?.keyboardVisible);
  };

  const onComposerEditingChange = (editing: boolean) => {
    const { composerEditing, suspended, recovery } = read();
    if (!untracked(usesMobileHost) || editing === composerEditing) {
      return;
    }
    const viewport = shellViewport.snapshot;
    if (editing) {
      patch({
        composerEditing: true,
        suspended: true,
        recovery: viewport ? recoveryFor(viewport) : undefined,
      });
    } else {
      patch({ composerEditing: false, suspended: recovery ? suspended : false });
    }
    if (suspended !== read().suspended) {
      ports.renewVersions();
    }
    viewportChanged();
  };

  const stopViewport = shellViewport.subscribe(() => untracked(viewportChanged));
  inject(DestroyRef).onDestroy(() => {
    stopViewport();
    clearTimeout(exitTimer);
  });

  return {
    /** Undefined unless the pane has the phone layout. Tracks what it reads. */
    present(layout: SidebarLayout): PaneMobileHost | undefined {
      if (!usesMobileHost()) {
        return undefined;
      }
      const state = sheet();
      const { destination } = state;
      const open =
        state.open ??
        ((inputs.routeFace() === "dashboard" || inputs.dashboardExpanded()) &&
          (layout.open === true ||
            (sidebarMainPanel(layout)?.slot ?? "conversation") !== "conversation"));
      return {
        scopeKey: owner(),
        open,
        exiting: state.exiting,
        suspended: state.suspended,
        mode: state.mode,
        height: destination.page?.presentation === "sheet" ? state.sheetHeight : state.height,
        reservedHeight: state.reservedHeight,
        destination,
        detailsMount: detailsMount(),
        setDetailsMount,
        navigate,
        reveal: (source) => navigate(read().destination, source),
        close: () => close(open),
        back,
        toggleExpanded,
        resize,
        keyboardVisible: keyboardVisible(),
        onComposerEditingChange,
      };
    },
    navigate,
    /** The state of the conversation that is shown, also on a wide screen. */
    sheet: sheet.asReadonly(),
    /** Starts over, even if the same conversation is shown again. */
    forget: () => forgotten.update((value) => value + 1),
    versionsShown: () => {
      const { open, suspended, destination } = sheet();
      return Boolean(
        usesMobileHost() &&
        open &&
        !suspended &&
        destination.area === "details" &&
        destination.page?.details?.kind === "versions",
      );
    },
  };
}

export type MobileHostState = ReturnType<typeof createMobileHost>;
