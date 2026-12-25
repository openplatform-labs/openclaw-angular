import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  signal,
  type TemplateRef,
} from "@angular/core";
import { projectChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import type { ChatActivityPillsProps } from "@ui/pages/chat/components/chat-activity-pills-types.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { PaneMobileDestination, PaneMobileHost } from "../../app/chat/contracts/pane-panels";
import { ChatActivityPills, ChatMachine } from "../../app/chat/details/environment";
import {
  ChatDetails,
  ChatMobilePeopleGrid,
  ChatPaneMobilePeople,
} from "../../app/chat/details/shell";
import type { MobileDetailsBindings } from "../../app/chat/details/shell/chat-details-mobile-host-content";
import { SidebarRegionView } from "../../app/chat/side-panel/region";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { GalleryState } from "../gallery-state";
import {
  ADA,
  BRANCH_DETAILS,
  BROKEN,
  CHILDREN,
  detailsApp,
  EMPTY,
  FULL,
  FULL_DETAILS,
  goal,
  KEY,
  LONG,
  nothing,
  PENDING_DETAILS,
  PEOPLE,
  placement,
  PLAIN_DETAILS,
  session,
  withGateway,
} from "./chat-details-fixtures";

type Page = NonNullable<NonNullable<PaneMobileDestination["page"]>["details"]>;

const viewer = ({ identity, label }: typeof ADA) => ({
  id: identity.id,
  identity,
  name: label,
  watchedSessions: [KEY],
});
const people = (count: number) =>
  projectChatMobilePeople({
    session: { ...FULL_DETAILS.selectedSession },
    sessionKey: KEY,
    viewers: [ADA, ...PEOPLE, ADA]
      .slice(0, count)
      .map((person, index) =>
        viewer(
          index === 4 ? { ...person, id: "eva", identity: { type: "profile", id: "eva" } } : person,
        ),
      ),
    mentionableUsers: [],
  });

const BINDINGS: MobileDetailsBindings = {
  goal: {
    connected: true,
    canAct: true,
    sessionId: "session-1",
    onGoalAction: nothing,
    onGoalSubmit: async () => true,
  },
  people: people(4),
  versions: {
    scopeKey: "ready",
    branches: [
      {
        leafEntryId: "now",
        headline: "Draft of the release notes",
        messageCount: 14,
        active: true,
      },
      { leafEntryId: "before", headline: LONG, messageCount: 6, active: false },
    ],
    query: { status: "ready" },
    branchSwitchDisabledReason: null,
    onBranchSelect: nothing,
  },
  pullRequests: {
    snapshot: {
      pullRequests: [...(FULL_DETAILS.pullRequests ?? [])],
      rateLimited: false,
      status: "ready",
    },
    requestRefresh: () => false,
  },
};

/** A phone whose sheet has the details, or a page that something else draws. */
@Component({
  selector: "gallery-details-sheet",
  imports: [ChatDetails, SidebarRegionView],
  template: `
    <app-sidebar-region-view
      narrow
      presentation="mobile"
      [presentationId]="name()"
      [layout]="layout"
      [mobileHost]="host()"
    />
    @if (details(); as details) {
      <openclaw-chat-details
        mobile
        externalTrigger
        [chat]="details"
        [presentation]="true"
        [mobileHost]="host()"
        [mobileBindings]="bindings"
      />
    }
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      width: min(390px, 100%);
      height: 640px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--bg);
      container: chat-pane / inline-size;
    }

    :host(.tall) {
      height: 960px;
    }
  `,
  host: { "[class.tall]": "tall()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DetailsSheet {
  readonly name = input.required<string>();
  readonly tall = input(false);
  readonly details = input<ChatDetailsProps>();
  readonly page = input<Page>();
  readonly view = input<TemplateRef<unknown>>();

  protected readonly layout = { columns: [] };
  protected readonly bindings = BINDINGS;
  private readonly chosen = signal<PaneMobileDestination | undefined>(undefined);
  private readonly mount = signal<HTMLElement | null>(null);
  private readonly setMount = (element: HTMLElement | null) => this.mount.set(element);
  protected readonly host = computed((): PaneMobileHost => {
    const details = this.page();
    const view = this.view();
    const title = this.name();
    const root: PaneMobileDestination = { area: "details" };
    const start: PaneMobileDestination = view
      ? { area: "details", page: { key: title, title, view }, backTo: root }
      : details
        ? { area: "details", page: { key: details.kind, title, details }, backTo: root }
        : root;
    return {
      scopeKey: title,
      open: true,
      exiting: false,
      suspended: false,
      mode: "expanded",
      height: undefined,
      reservedHeight: 0,
      destination: this.chosen() ?? start,
      detailsMount: this.mount(),
      setDetailsMount: this.setMount,
      navigate: (destination) => this.chosen.set(destination),
      reveal: nothing,
      close: nothing,
      back: () => this.chosen.set(root),
      toggleExpanded: nothing,
      resize: nothing,
      keyboardVisible: false,
      onComposerEditingChange: nothing,
    };
  });
}

/** The details of a session in the sheet of a phone, and what the composer and header show. */
@Component({
  selector: "gallery-chat-details-phone",
  imports: [
    ChatActivityPills,
    ChatMachine,
    ChatMobilePeopleGrid,
    ChatPaneMobilePeople,
    DetailsSheet,
    DialogHost,
    GalleryState,
    NgTemplateOutlet,
  ],
  template: `
    <openclaw-dialog-host />
    <ng-template #sheet let-state>
      <gallery-details-sheet
        [name]="state.label"
        [tall]="state.label === 'Everything'"
        [details]="state.details"
        [page]="state.page"
      />
    </ng-template>
    <ng-template #pills let-pills><app-chat-activity-pills [pills]="pills" /></ng-template>
    <ng-template #header>
      @for (count of [2, 3, 4, 5]; track count) {
        <app-chat-mobile-people-grid
          label="People"
          controls="people-page"
          [expanded]="false"
          [people]="people(count)"
        />
      }
    </ng-template>
    <ng-template #page let-view="view">
      <gallery-details-sheet [name]="view.label" [view]="view.template" />
    </ng-template>
    <ng-template #peoplePage>
      <app-chat-pane-mobile-people controls="people-page" [people]="people(4)" />
    </ng-template>
    <ng-template #workerPage><app-chat-machine [placement]="machines[0]!" /></ng-template>
    <ng-template #offlinePage><app-chat-machine [placement]="machines[1]!" /></ng-template>
    <ng-template #gatewayPage><app-chat-machine [placement]="machines[2]!" /></ng-template>

    <gallery-state label="Above the message">
      @for (item of activities; track $index) {
        <div class="composer">
          <ng-container
            [ngTemplateOutlet]="pills"
            [ngTemplateOutletContext]="{ $implicit: item }"
            [ngTemplateOutletInjector]="full"
          />
        </div>
      }
    </gallery-state>
    <gallery-state label="People in the header and on their page">
      <div class="row">
        <ng-container [ngTemplateOutlet]="header" [ngTemplateOutletInjector]="full" />
      </div>
    </gallery-state>
    <gallery-state label="Pages of the people and the computer">
      <div class="sheets">
        @for (
          view of [
            { label: "People", template: peoplePage },
            { label: "Machine", template: workerPage },
            { label: "Machine that is offline", template: offlinePage },
            { label: "Gateway", template: gatewayPage },
          ];
          track view.label
        ) {
          <ng-container
            [ngTemplateOutlet]="page"
            [ngTemplateOutletContext]="{ view }"
            [ngTemplateOutletInjector]="full"
          />
        }
      </div>
    </gallery-state>
    <gallery-state label="The details">
      <div class="sheets">
        @for (state of states; track state.label) {
          <div>
            <h3>{{ state.label }}</h3>
            <ng-container
              [ngTemplateOutlet]="sheet"
              [ngTemplateOutletContext]="{ $implicit: state }"
              [ngTemplateOutletInjector]="state.injector"
            />
          </div>
        }
      </div>
    </gallery-state>
  `,
  styles: `
    .sheets,
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: flex-start;
    }

    .sheets > * {
      flex: none;
      width: min(400px, 100%);
    }

    .composer {
      width: min(400px, 100%);
      margin-bottom: var(--space-3);
    }

    h3 {
      margin: 0 0 var(--space-2);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatDetailsPhoneSection {
  private readonly injector = inject(Injector);
  protected readonly full = detailsApp(this.injector, FULL);
  private readonly state = (
    label: string,
    details: ChatDetailsProps,
    injector: Injector,
    page?: Page,
  ) => ({ label, details: withGateway(details, injector), injector, page });

  protected readonly states = [
    this.state("Everything", FULL_DETAILS, this.full),
    this.state("Nothing special", PLAIN_DETAILS, detailsApp(this.injector, EMPTY)),
    this.state("Offline and failed", BRANCH_DETAILS, detailsApp(this.injector, BROKEN)),
    this.state("Loading", PENDING_DETAILS, detailsApp(this.injector, {})),
    ...(
      [
        "goal",
        "task-progress",
        "people",
        "outputs",
        "automations",
        "pull-requests",
        "versions",
      ] as const
    ).map((kind) => this.state(kind, FULL_DETAILS, this.full, { kind } as Page)),
    ...(["outputs", "automations"] as const).map((kind) =>
      this.state(`${kind}, empty`, PLAIN_DETAILS, detailsApp(this.injector, EMPTY), { kind }),
    ),
    this.state("automations, failed", FULL_DETAILS, detailsApp(this.injector, BROKEN), {
      kind: "automations",
    }),
  ];
  protected readonly people = people;
  protected readonly machines = [
    {
      session: session({ placement: placement() }),
      onPlacementMove: nothing,
      onPlacementReclaim: nothing,
    },
    {
      session: session({ placement: placement("offline") }),
      placementReclaimDisabledReason: "Reconnect the device to stop and sync its workspace.",
      onPlacementMove: nothing,
    },
    { session: session() },
  ];
  protected readonly activities: readonly ChatActivityPillsProps[] = [
    { presented: true, approvalPending: false, goal: { value: goal(), onOpen: nothing } },
    {
      presented: true,
      approvalPending: false,
      subagents: {
        activities: CHILDREN.map((row) => ({
          session: row,
          key: row.key,
          label: row.label ?? "",
          status: "running" as const,
          listed: true,
        })),
        onOpen: nothing,
      },
      goal: { value: goal({ status: "paused" }), onOpen: nothing },
    },
    {
      presented: true,
      approvalPending: false,
      goal: { value: goal({ objective: LONG }), goalRunState: "waiting", onOpen: nothing },
      progress: {
        card: FULL_DETAILS.progressCard!,
        pane: { connected: true, subagentSessions: [], subagentSessionsHydrated: true },
        hasActiveRun: true,
        onOpen: nothing,
      },
      pullRequests: {
        items: FULL_DETAILS.pullRequests ?? [],
        status: "ready",
        onOpen: nothing,
      },
    },
  ];
}
