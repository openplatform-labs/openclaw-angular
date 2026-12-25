import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { personActivityLink } from "@ui/components/person-activity-link.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { sessionParticipantIdentityKey } from "@ui/lib/chat/sender-label.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { projectSessionPeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { hasOfflineChatDevice } from "@ui/pages/chat/chat-pane-placement.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { HoverMarquee } from "../../../shared/identity/hover-marquee";
import { PersonAvatarLink } from "../../../shared/identity/person-link";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { ViewerFacepile } from "../../../shared/identity/viewer-facepile";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutHint } from "../../../shared/ui/kbd";
import { MobileHeaderNotice } from "../../../shell/sidebar/frame/mobile-header-notice";
import { MobileNavToggle } from "../../../shell/sidebar/frame/mobile-nav-toggle";
import { ChatSessionSharing, ChatSessionSharingPlaceholder } from "../sharing/chat-session-sharing";
import { ChatSessionPublicIndicator } from "../sharing/public-indicator";
import { ChatHeaderSessionMenu } from "./chat-header-session-menu";
import { AgentCrumb, IdentityCrumbs } from "./chat-pane-header-identity";
import { ChatPaneLayoutMenu } from "./chat-pane-layout-menu";
import { createChatPaneMobileComposition } from "./chat-pane-mobile-composition";
import { MobileHeaderPanelControls } from "./chat-pane-mobile-header";
import { ChatPanePlacement } from "./chat-pane-placement";
import {
  DetailsGlyph,
  PaneConnection,
  PaneHeaderPresence,
  PaneSubagentStop,
  RunningSubagents,
} from "./header-parts";
import { chatPaneLayoutModel } from "./layout-model";
import type { ChatPaneHeaderProps, ChatPaneHeaderSlots } from "./pane-header.types";
import { ChatPanelHeaderActions } from "./panel-header-actions";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * The header of a pane, in its three forms: beside other panes, in the header of a narrow window,
 * and above the conversation on a phone. It only draws what `props` say; `app-pane-header` gives it
 * those of the pane. Source: ui/src/pages/chat/components/chat-pane-header.tsx.
 */
@Component({
  selector: "app-chat-pane-header",
  imports: [
    AgentCrumb,
    ChatHeaderSessionMenu,
    ChatPaneLayoutMenu,
    ChatPanelHeaderActions,
    ChatPanePlacement,
    ChatSessionPublicIndicator,
    ChatSessionSharing,
    ChatSessionSharingPlaceholder,
    DetailsGlyph,
    HoverMarquee,
    IconButton,
    IconDirective,
    IdentityCrumbs,
    MobileHeaderNotice,
    MobileHeaderPanelControls,
    MobileNavToggle,
    NgTemplateOutlet,
    PaneConnection,
    PaneHeaderPresence,
    PaneSubagentStop,
    PersonAvatarLink,
    RunningSubagents,
    SessionOwnerChip,
    ShortcutHint,
    Tooltip,
    TranslatePipe,
    ViewerFacepile,
  ],
  templateUrl: "./chat-pane-header.html",
  styleUrls: [
    "./styles/pane-header.css",
    "./styles/pane-header-merged.css",
    "./styles/mobile-header.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneHeader {
  readonly props = input.required<ChatPaneHeaderProps>();
  readonly slots = input<ChatPaneHeaderSlots>({});

  private readonly root = viewChild<ElementRef<HTMLElement>>("root");
  private readonly menu = viewChild(ChatHeaderSessionMenu);
  /** The element with the role, for who needs its place or its size. */
  readonly element = computed(() => this.root()?.nativeElement);

  protected readonly composition = createChatPaneMobileComposition({
    header: this.props,
    slots: this.slots,
    root: () => this.element(),
    actionSource: () => this.menu()?.readTrigger(),
  });

  protected readonly icons = {
    close: iconFor("x"),
    conversation: iconFor("messageSquare"),
    details: iconFor("listChecks"),
    incognito: iconFor("incognito"),
    machine: iconFor("monitor"),
    panels: iconFor("sessionPanels"),
    panelsActive: iconFor("sessionPanelsActive"),
  };
  protected readonly toggleSidebar = KEYBOARD_SHORTCUT_COMBOS.toggleSidebar;
  protected readonly mobile = this.composition.mobile;
  protected readonly layout = computed(() => chatPaneLayoutModel(this.props()));
  protected readonly phoneLayout = computed(() => ({ ...this.props(), mobile: true }));
  protected readonly sideOpen = computed(() => {
    const { sidebarLayout } = this.props();
    return sidebarLayout?.open === true && !sidebarLayout.expanded;
  });
  /** With details beside the conversation, those name the subagents. */
  protected readonly showsSubagents = computed(() => {
    const { detailsControl, mergedChrome } = this.props();
    return mergedChrome || detailsControl === undefined;
  });
  protected readonly stackedStatus = computed(
    () =>
      !this.mobile() &&
      this.props().narrow &&
      this.showsSubagents() &&
      (this.props().runningSubagentCount ?? 0) > 0,
  );
  protected readonly hasMenu = computed(() => {
    const header = this.props();
    const bubbles = header.sessionMenu?.viewOptions().some(({ id }) => id === "speech-bubbles");
    return Boolean(
      this.mobile() ||
        header.sessionMenu?.model() ||
        bubbles ||
        (!header.actionsDisabled &&
          (header.onClosePane || (!header.mergedChrome && header.onOpenSplitView))),
    );
  });
  protected readonly offlineMachine = computed(() => {
    const { gatewayStatus, mergedChrome, session } = this.props();
    return !mergedChrome && !gatewayStatus?.kind && hasOfflineChatDevice(session)
      ? this.composition.machineName()
      : undefined;
  });

  /** Without details and without a sharing control, nothing else says whose session it is. */
  private readonly namesOwner = computed(() => {
    const { detailsControl, mergedChrome, showOwnerChip } = this.props();
    return !mergedChrome && detailsControl === undefined && showOwnerChip === true;
  });
  protected readonly owner = computed(() => {
    const { narrow, personActivity, session, sharingControl, sharingPlaceholder } = this.props();
    const owner = session?.owner;
    if (!this.namesOwner() || !owner?.actor || sharingControl || (!narrow && sharingPlaceholder)) {
      return undefined;
    }
    const { actor, assignedAt } = owner;
    return {
      actor,
      attribution: assignedAt === undefined ? ("created" as const) : ("owned" as const),
      link: personActivityLink(
        actor.identity?.type === "profile" ? actor.identity.id : undefined,
        personActivity,
        actor.label,
      ),
    };
  });
  protected readonly participants = computed(() => {
    const { mobileSharing, session, sharingControl } = this.props();
    if (!this.namesOwner()) {
      return undefined;
    }
    const ownerIdentity = session?.owner?.actor.identity;
    const people = projectSessionPeople(
      session,
      (mobileSharing ?? sharingControl)?.state?.result,
    ).filter(
      ({ identity }) =>
        !ownerIdentity ||
        sessionParticipantIdentityKey(identity) !== sessionParticipantIdentityKey(ownerIdentity),
    );
    return people.length ? people : undefined;
  });
  protected readonly participantCount = computed(() =>
    Math.max(this.props().session?.participantCount ?? 0, this.participants()?.length ?? 0),
  );

  /** In the native apps the empty parts of the header move the window. */
  protected dragWindow(event: MouseEvent): void {
    if (!this.mobile()) {
      beginNativeWindowDrag(event);
    }
  }
}
