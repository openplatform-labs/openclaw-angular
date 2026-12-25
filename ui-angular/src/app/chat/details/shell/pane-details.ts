import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
} from "@angular/core";
import type { ChatDetailsElements } from "@ui/pages/chat/components/chat-details-geometry.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { isSidebarSlotVisible, sidebarMainPanel } from "@ui/pages/chat/sidebar-layout.ts";
import type { ChatSessionFeatures } from "../../../pages/chat/session-features";
import { PANE_CORE } from "../../contracts/pane-core";
import { PANE_PANELS, type PaneDetailsView } from "../../contracts/pane-panels";
import type { ChatHeaderDetailsContext } from "../../header/menu/pane-header.types";
import { ChatDetails } from "./chat-details";
import type { ChatDetailsGoalBinding } from "./chat-details-goal";
import type { MobileDetailsBindings } from "./chat-details-mobile-host-content";

/** The view chooses the icons of the outputs itself. */
const NO_ICONS = { renderArtifactIcon: () => undefined, renderViewAllIcon: () => undefined };

/**
 * The details of the pane that it is in. The header of the pane shows it among its actions:
 *
 *     <ng-template #details let-context>
 *       <app-pane-details [features]="pane.features" [context]="context" [elements]="elements"
 *         [goal]="goal()" [onScrollPortRef]="region.scrollFades.register" />
 *     </ng-template>
 *     <app-pane-header [features]="pane.features" [slots]="{ details }" />
 *
 * `elements` are the parts of the pane that say where there is room.
 */
@Component({
  selector: "app-pane-details",
  imports: [ChatDetails],
  template: `
    @if (model(); as details) {
      <openclaw-chat-details
        [chat]="chat()"
        [elements]="elements()"
        [presentation]="presented()"
        [dockingLayout]="details.dockingLayout"
        [setRef]="register"
        [mobile]="core.mergedChrome() && !core.inputs.subagentReader()"
        [nativePresentation]="details.presentation"
        [mobileHost]="panels.mobileHost()"
        [mobileBindings]="bindings()"
        [contentPending]="details.contentPending"
        [deferDiscovery]="details.deferDiscovery"
        [conversationVisible]="conversationVisible()"
        [conversationMain]="details.conversationMain"
        [emptySidebar]="details.emptySidebar"
        [externalTrigger]="!details.conversationMain"
        [triggerContent]="core.mergedChrome() ? undefined : glyph"
        (requestDetails)="core.requestSessionDetails()"
      />
    }
    <ng-template #glyph>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="5" cy="7" r="3" />
        <circle cx="5" cy="17" r="3" />
        <path d="M13 7h8M13 17h8" />
      </svg>
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneDetails {
  readonly features = input.required<Pick<ChatSessionFeatures, "details">>();
  readonly elements = input<ChatDetailsElements>();
  /** The computer and the versions of the session, which the header knows. */
  readonly context = input<ChatHeaderDetailsContext>();
  /** The actions of the goal, which belong to the composer. */
  readonly goal = input<ChatDetailsGoalBinding>();
  /** Fades what scrolls in the sheet of a phone. The side region has it as `scrollFades.register`. */
  readonly onScrollPortRef = input<(element: HTMLElement) => () => void>();

  protected readonly core = inject(PANE_CORE);
  protected readonly panels = inject(PANE_PANELS);

  protected readonly model = computed(() => this.features().details());
  protected readonly chat = computed((): ChatDetailsProps | undefined => {
    const props = this.model()?.props;
    const context = this.context();
    return (
      props && {
        ...props,
        // ui/src has the types of these in .tsx files, which makes them required here.
        userId: props.userId,
        subagentParentKey: props.subagentParentKey,
        subagentSessions: props.subagentSessions,
        subagentSessionsHydrated: props.subagentSessionsHydrated,
        subagentSessionsUnavailable: props.subagentSessionsUnavailable,
        onOpenSubagent: props.onOpenSubagent,
        onOpenSubagents: props.onOpenSubagents,
        personActivity: props.personActivity,
        onScrollPortRef: this.onScrollPortRef(),
        environment: {
          ...props.environment,
          placement: context?.placement,
          onOpenMachine: context?.onOpenMachine,
        },
        outputs: props.outputs && { ...props.outputs, ...NO_ICONS },
      }
    );
  });
  protected readonly bindings = computed((): MobileDetailsBindings | undefined => {
    const pages = this.model()?.pages;
    return (
      pages && {
        sharing: pages.sharing,
        people: pages.people,
        peopleMentions: pages.peopleMentions,
        pullRequests: pages.pullRequests,
        goal: this.goal(),
        versions: this.context()?.versions,
      }
    );
  });
  protected readonly presented = computed(() => {
    if (this.model()?.presentation !== "desktop") {
      return this.core.presented();
    }
    const layout = this.panels.layout();
    const slot = sidebarMainPanel(layout)?.slot ?? "conversation";
    return isSidebarSlotVisible(layout, slot) && this.core.visuallyPresented();
  });
  protected readonly conversationVisible = computed(() =>
    isSidebarSlotVisible(this.panels.layout(), "conversation"),
  );

  private release: (() => void) | undefined;
  /** The panels open and close the details, too. */
  protected readonly register = (view: PaneDetailsView | undefined): void => {
    this.release?.();
    this.release = view && this.panels.registerDetails(view);
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.register(undefined));
  }
}
