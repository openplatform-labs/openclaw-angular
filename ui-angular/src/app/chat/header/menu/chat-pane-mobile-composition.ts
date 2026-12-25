import {
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  type Signal,
  untracked,
} from "@angular/core";
import { isIncognitoSessionKey } from "@openclaw-src/shared/incognito-session-key.js";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { hasOfflineChatDevice, showsChatMachineMenu } from "@ui/pages/chat/chat-pane-placement.ts";
import { canManageChatSessionSharing } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import type { SessionPlacementPresentation } from "../../../pages/sessions/state/operations/placement-picker";
import { createMediaQuery } from "../../../shared/content/platform";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { closeMenusWithin } from "../../../shared/floating/menu-registry";
import type { MobileHeaderNoticeContent } from "../../../shell/sidebar/frame/mobile-header-notice";
import type { PaneView } from "../../contracts/chat-pane";
import type { PaneMobileDestination, PaneMobileHost } from "../../contracts/pane-panels";
import type { ChatSessionSharingMobileNavigation } from "../sharing/chat-session-sharing-mobile-adapter";
import type { HeaderSessionMenuPhone } from "./chat-header-session-menu";
import { HeaderSlotPage, LazyHeaderPage } from "./header-pages";
import type { ChatPanePlacementProps } from "./machine-presentation";
import type {
  ChatHeaderDetailsContext,
  ChatHeaderPeopleGridContext,
  ChatHeaderPeoplePageContext,
  ChatPaneHeaderProps,
  ChatPaneHeaderSlots,
} from "./pane-header.types";

registerEnglishCatalog(registerChatSessionEnglish);

type MoveRequest = Parameters<SessionPlacementPresentation>[0];

export type ChatPaneMobileCompositionOptions = {
  readonly header: Signal<ChatPaneHeaderProps>;
  readonly slots: Signal<ChatPaneHeaderSlots>;
  /** The header itself, whose menus close when it changes between phone and desktop. */
  readonly root: () => HTMLElement | undefined;
  /** The button of the session menu: closing a page gives the focus back to it. */
  readonly actionSource: () => HTMLElement | undefined;
};

export type ChatPaneMobileComposition = ReturnType<typeof createChatPaneMobileComposition>;

/**
 * What the header and the sheet of a phone have in common: the pages for the people, the sharing
 * and the computer of the session, and what leads to them. Needs an injection context. Source:
 * ui/src/pages/chat/components/chat-pane-mobile-composition.tsx.
 */
export function createChatPaneMobileComposition(options: ChatPaneMobileCompositionOptions) {
  const { actionSource, header, slots } = options;
  const host = computed((): PaneMobileHost | undefined => header().detailsControl?.mobileHost);
  const mobile = computed(() => header().mergedChrome && host() !== undefined);
  const presented = computed(() => mobile() && header().presented);
  const compactActions = createMediaQuery("(max-width: 349px)");
  const sharing = computed(() => header().mobileSharing);
  const incognito = computed(
    () =>
      Boolean(header().incognito ?? header().session?.incognito) ||
      isIncognitoSessionKey(header().session?.key),
  );
  const isAt = (destination: PaneMobileDestination, needsVisible = false) => {
    const current = host();
    return (
      current !== undefined &&
      current.open &&
      (!needsVisible || !current.suspended) &&
      current.destination === destination
    );
  };
  const isWanted = (destination: PaneMobileDestination) => {
    const scopeKey = untracked(host)?.scopeKey;
    return () =>
      untracked(() => isAt(destination, true) && host()?.scopeKey === scopeKey && !destroyed);
  };
  let destroyed = false;

  const machineName = signal<string | undefined>(undefined);
  const readMachineName = computed(() => header().readMachineName);
  effect((onCleanup) => {
    const read = readMachineName();
    let current = true;
    onCleanup(() => (current = false));
    untracked(() => {
      machineName.set(undefined);
      read?.().then(
        (name) => {
          if (current) {
            machineName.set(name);
          }
        },
        // The reader reports its errors in the pane itself.
        () => {},
      );
    });
  });
  const placement = computed((): ChatPanePlacementProps => {
    const { onMobilePlacementStop, placementControl } = header();
    const name = machineName();
    return {
      ...(placementControl ?? { session: undefined }),
      machineName: name,
      onPlacementReclaim: onMobilePlacementStop
        ? () => void onMobilePlacementStop(name)
        : placementControl?.onPlacementReclaim,
    };
  });
  const hasMachine = computed(() => showsChatMachineMenu(placement().session));

  const peopleId = computed(() => `${header().paneId}-mobile-people`);
  const sharingAvailable = computed(() => {
    const session = sharing()?.session;
    return session !== undefined && canManageChatSessionSharing(session);
  });
  const openSharing = () =>
    untracked(() => {
      const current = sharing();
      if (!sharingAvailable() || !current || current.openDisabledReason) {
        return;
      }
      current.onOpen();
      host()?.navigate(sharingPage, isAt(people) ? undefined : actionSource());
    });

  const peopleView = computed((): PaneView | undefined => {
    const template = slots().peoplePage;
    const context: ChatHeaderPeoplePageContext = {
      header: header(),
      controls: peopleId(),
      onClose: closeHost,
      onOpenSharing: openSharing,
    };
    return template && { component: HeaderSlotPage, inputs: { template, context } };
  });
  const people: PaneMobileDestination = {
    area: "details",
    backTo: { area: "details" },
    page: {
      key: "people",
      get title() {
        return t("chat.sessionHeader.people");
      },
      get view() {
        return peopleView();
      },
    },
  };

  const sharingParts = lazyComponent(() =>
    import("./mobile-sharing-page").then((module) => module.MobileSharingPage),
  );
  const sharingNavigation: ChatSessionSharingMobileNavigation = {
    onOpenSharing: openSharing,
    onOpenAccess: () => untracked(host)?.navigate(accessPage),
    onApplied: () => untracked(host)?.navigate(sharingPage),
    accessTarget: () =>
      untracked(() => (presented() && isAt(accessPage, true) ? accessPage : undefined)),
  };
  const sharingView = (page: "sharing" | "access", destination: () => PaneMobileDestination) =>
    computed(
      (): PaneView => ({
        component: LazyHeaderPage,
        inputs: {
          source: sharingParts,
          inputs: { page, sharing: sharing(), navigation: sharingNavigation },
          isWanted: isWanted(destination()),
        },
      }),
    );
  const sharingContent = sharingView("sharing", () => sharingPage);
  const accessContent = sharingView("access", () => accessPage);
  const sharingPage: PaneMobileDestination = {
    area: "details",
    backTo: people,
    page: {
      key: "sharing",
      get title() {
        return t("chat.sessionSharing.sharingOptions");
      },
      get view() {
        return sharingContent();
      },
    },
  };
  const accessPage: PaneMobileDestination = {
    area: "details",
    backTo: sharingPage,
    page: {
      key: "sharing-access",
      get title() {
        return t("chat.sessionSharing.sessionAccess");
      },
      get view() {
        return accessContent();
      },
    },
  };

  const machineView = computed((): PaneView | undefined => {
    const template = slots().machinePage;
    const props = placement();
    const context: ChatPanePlacementProps = {
      ...props,
      onPlacementMove: header().onMobilePlacementMove ? openMove : props.onPlacementMove,
    };
    return template && { component: HeaderSlotPage, inputs: { template, context } };
  });
  const machinePage: PaneMobileDestination = {
    area: "details",
    backTo: { area: "details" },
    page: {
      key: "machine",
      get title() {
        return t("sessionsView.placementFactMachine");
      },
      get view() {
        return machineView();
      },
    },
  };
  const openMachine = (source?: HTMLElement) => untracked(host)?.navigate(machinePage, source);

  const moveRequest = signal<MoveRequest | undefined>(undefined);
  let moveSessionKey: string | undefined;
  const picker = lazyComponent(() =>
    import("../../../shared/session-actions/views/placement/session-placement-picker").then(
      (module) => module.SessionPlacementPicker,
    ),
  );
  const moveView = computed((): PaneView | undefined => {
    const request = moveRequest();
    return (
      request && {
        component: LazyHeaderPage,
        inputs: {
          source: picker,
          inputs: { choice: request.choice, inline: true },
          isWanted: isWanted(movePage),
        },
      }
    );
  });
  const movePage: PaneMobileDestination = {
    area: "details",
    backTo: machinePage,
    page: {
      key: "machine-move",
      get title() {
        return moveRequest()?.title ?? t("sessionsView.moveSessionTitle");
      },
      get view() {
        return moveView();
      },
    },
  };
  const openMove = () =>
    untracked(() => {
      const sessionKey = header().session?.key;
      const present: SessionPlacementPresentation = (request) =>
        untracked(() => {
          if (!host() || header().session?.key !== sessionKey) {
            request.cancel();
            return () => {};
          }
          moveSessionKey = sessionKey;
          moveRequest.set(request);
          host()?.navigate(movePage);
          return () =>
            untracked(() => {
              moveRequest.set(undefined);
              if (isAt(movePage)) {
                host()?.navigate(machinePage);
              }
            });
        });
      void header().onMobilePlacementMove?.(present);
    });
  // Another session, or leaving the page once it was open, is a "no".
  const moveVisited = linkedSignal<
    { readonly request: MoveRequest | undefined; readonly here: boolean },
    { readonly request: MoveRequest | undefined; readonly visited: boolean }
  >({
    source: () => ({ request: moveRequest(), here: isAt(movePage) }),
    computation: ({ here, request }, previous) => ({
      request,
      visited:
        request !== undefined &&
        (here || (previous?.value.request === request && previous.value.visited)),
    }),
  });
  effect(() => {
    const { request, visited } = moveVisited();
    if (
      request &&
      (header().session?.key !== moveSessionKey ||
        (visited && host() !== undefined && !isAt(movePage)))
    ) {
      untracked(() => request.cancel());
    }
  });
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    untracked(moveRequest)?.cancel();
  });

  const surface = computed(() =>
    header().presented ? (mobile() ? "phone" : "desktop") : "parked",
  );
  effect((onCleanup) => {
    surface();
    onCleanup(() => {
      const root = options.root();
      if (root) {
        closeMenusWithin(root);
      }
    });
  });
  // The sheet is replaced while the window turns; the people stay open then.
  const peopleActive = linkedSignal<PaneMobileHost | undefined, boolean>({
    source: host,
    computation: (current, previous) =>
      current ? current.open && current.destination === people : (previous?.value ?? false),
  });
  const activateMentions = computed(() =>
    peopleActive() ? header().mobilePeopleMentions?.activate : undefined,
  );
  effect((onCleanup) => {
    const activate = activateMentions();
    if (activate) {
      const stop = untracked(activate);
      onCleanup(() => untracked(stop));
    }
  });

  const commandsAvailable = computed(() => {
    const { gatewayStatus } = header();
    return !mobile() || !gatewayStatus?.kind || gatewayStatus.kind === "connected";
  });
  const pageOpen = computed(() => {
    const current = host();
    return Boolean(
      presented() && current?.open && current.destination.page?.key.startsWith("session-"),
    );
  });
  const menuHost: HeaderSessionMenuPhone["host"] = {
    open: (destination, source) => untracked(host)?.navigate(destination, source),
    close: () => closeHost(),
    isCurrent: (page) => {
      const current = host();
      return Boolean(
        presented() && current?.open && !current.suspended && current.destination.page === page,
      );
    },
  };
  function closeHost(): void {
    untracked(host)?.close();
  }

  return {
    mobile,
    presented,
    incognito,
    machineName: machineName.asReadonly(),
    deviceOffline: computed(() => hasOfflineChatDevice(placement().session)),
    compactActions,
    panelsOpen: computed(() => Boolean(host()?.open && !host()?.suspended)),
    openPanels: (source: HTMLElement) => untracked(host)?.reveal(source),
    details: computed((): ChatHeaderDetailsContext => ({
      placement: hasMachine() ? placement() : undefined,
      onOpenMachine:
        header().detailsControl?.nativePresentation === "mobile" ? () => openMachine() : undefined,
      versions: header().mobileVersions,
    })),
    /** Undefined when nobody else is there, or nobody may be shown. */
    peopleGrid: computed((): ChatHeaderPeopleGridContext | undefined => {
      const shown = header().mobilePeople;
      return mobile() && !incognito() && shown?.header.length
        ? {
            people: shown,
            label: t("chat.sessionHeader.people"),
            morePeople: (count) => t("chat.sessionHeader.morePeople", { count: String(count) }),
            controls: peopleId(),
            expanded: isAt(people, true),
            onOpen: openPeople,
          }
        : undefined;
    }),
    notice: computed((): MobileHeaderNoticeContent | undefined => {
      const { gatewayStatus } = header();
      const name = machineName();
      if (!mobile()) {
        return undefined;
      }
      if (gatewayStatus?.kind && gatewayStatus.kind !== "connected") {
        return { kind: "gateway", status: gatewayStatus.kind, onRetry: gatewayStatus.onRetry };
      }
      return hasOfflineChatDevice(placement().session) && name
        ? { kind: "device-offline", deviceName: name, onOpenMachine: openMachine }
        : undefined;
    }),
    /** What the phone layout adds to the session menu. */
    menu: computed((): HeaderSessionMenuPhone | undefined =>
      mobile()
        ? {
            host: menuHost,
            pageOpen: pageOpen(),
            compact: compactActions(),
            commands: commandsAvailable(),
            onPanels: () => untracked(host)?.reveal(actionSource()),
            onMove: openMove,
            onMachine: hasMachine() ? () => openMachine(actionSource()) : undefined,
            onSharing:
              sharingAvailable() && (!header().mobilePeople?.header.length || incognito())
                ? openSharing
                : undefined,
          }
        : undefined,
    ),
  };

  /** The page of the people is long, so it opens at its full height. */
  function openPeople(source: HTMLElement): void {
    const current = untracked(host);
    if (!current) {
      return;
    }
    if (current.mode !== "expanded") {
      const shell = current.detailsMount?.closest(".chat-mobile-host");
      current.toggleExpanded(
        current.open && !current.suspended ? (shell?.getBoundingClientRect().height ?? 0) : 0,
      );
    }
    current.navigate(people, source);
  }
}
