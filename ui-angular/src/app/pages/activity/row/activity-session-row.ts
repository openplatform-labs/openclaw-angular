import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { sessionActivityTimestamp } from "@openclaw-src/shared/session-activity-timestamp.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { projectGateway } from "@ui/lib/reactive/application.ts";
import { i18nRevision, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  sharedAgentIdentityProjection,
  sharedAgentsProjection,
} from "@ui/lib/reactive/shared-application-projections.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import {
  isSessionKeyAddressable,
  resolveSessionNavigationAgentId,
  resolveSessionPreferredFace,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import {
  isUiGlobalScopeConfigured,
  parseAgentSessionKey,
  resolveUiConfiguredMainKey,
  scopedSessionArtifactKey,
} from "@ui/lib/sessions/session-key.ts";
import {
  activityRowIdentity,
  sessionActivityCreator,
} from "@ui/pages/activity/session-activity.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { iconFor } from "../../../shared/ui/icons";
import { SessionAgentAvatar } from "../../sessions/list/session-agent-avatar";
import { isViewerUnread, sessionFacts } from "../../sessions/list/session-row-model";
import { SessionStateSlot } from "../../sessions/list/session-state-slot";
import { openActivityChat, presentActivityLink } from "./chat-return";
import { isUnresolvedPerson } from "./person-label";
import { ActivitySessionFacts, activitySessionFacts } from "./session-facts";
import { ActivitySessionGit } from "./session-git";
import { ActivitySessionImages } from "./session-images";
import { ActivitySessionRecap } from "./session-recap";
import { UnknownPersonAvatar } from "./unknown-person-avatar";

registerEnglishCatalog(registerActivityEnglish);
registerEnglishCatalog(registerSessionOrganizationEnglish);

/** A session in the activity feed. A click anywhere in it opens the session. */
@Component({
  selector: "app-activity-session-row",
  imports: [
    ActivitySessionFacts,
    ActivitySessionGit,
    ActivitySessionImages,
    ActivitySessionRecap,
    IconDirective,
    SessionAgentAvatar,
    SessionOwnerChip,
    SessionStateSlot,
    TranslatePipe,
    UnknownPersonAvatar,
  ],
  templateUrl: "./activity-session-row.html",
  styleUrl: "../styles/row.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "activity-feed__session-row",
    "[class.activity-feed__session-row--link]": "target() !== null",
    "[class.session-row--unread]": "unread()",
    "(click)": "rowClick($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitySessionRow {
  readonly row = input.required<GatewaySessionRow>();
  readonly summaryRetry = input<(row: GatewaySessionRow) => void>();
  /** The person of the profile has this session open right now. */
  readonly viewing = input(false);

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly now = createVisibleTime(60_000);
  private readonly link = viewChild<ElementRef<HTMLElement>>("link");
  protected readonly viewingIcon = iconFor("eye");

  readonly identity = computed(() => activityRowIdentity(this.row()));
  private readonly snapshot = computed(() => projectGateway(this.context.gateway).read().snapshot);
  private readonly agentsList = computed(
    () => sharedAgentsProjection(this.context.agents).read().agentsList,
  );
  protected readonly agents = computed(() => this.agentsList()?.agents ?? []);
  private readonly navigationAgentId = computed(() => {
    // The function reads both from the context.
    this.agentsList();
    this.snapshot();
    return resolveSessionNavigationAgentId(this.context);
  });
  protected readonly agentId = computed(() => {
    const { key, agentId } = this.row();
    return parseAgentSessionKey(key)?.agentId ?? agentId ?? this.navigationAgentId();
  });
  protected readonly agentIdentityById = computed(() => {
    const id = this.agentId();
    const identity = sharedAgentIdentityProjection(this.context.agentIdentity).read().get(id);
    return identity ? { [id]: identity } : {};
  });

  private readonly face = computed(() => resolveSessionPreferredFace(this.row()));
  protected readonly target = computed(() => {
    const row = this.row();
    const host = { agentsList: this.agentsList(), hello: this.snapshot().hello };
    return isSessionKeyAddressable(row.key, isUiGlobalScopeConfigured(host))
      ? sessionNavigationTarget({
          face: this.face(),
          sessionKey: row.key,
          fallbackAgentId: row.key === "global" ? this.agentId() : this.navigationAgentId(),
          basePath: this.context.basePath,
          row,
          mainKey: resolveUiConfiguredMainKey(host),
        })
      : null;
  });
  protected readonly title = computed(() => {
    i18nRevision();
    return resolveSessionDisplayName(this.row().key, this.row());
  });
  protected readonly creator = computed(() => sessionActivityCreator(this.row()));
  protected readonly unresolvedCreator = computed(() => {
    const actor = this.creator();
    return (
      actor !== null &&
      !actor.avatarUrl?.trim() &&
      isUnresolvedPerson({ id: actor.id, name: actor.label })
    );
  });

  private readonly facts = computed(() => activitySessionFacts(this.row()));
  protected readonly groupFacts = computed(() =>
    this.facts().filter((fact) => fact.key === "group"),
  );
  protected readonly otherFacts = computed(() =>
    this.facts().filter((fact) => fact.key !== "group"),
  );
  protected readonly branch = computed(
    () => sessionFacts(this.row()).find((fact) => fact.key === "branch")?.text,
  );
  protected readonly artifactKey = computed(() =>
    scopedSessionArtifactKey(this.row().key, this.agentId()),
  );
  protected readonly unread = computed(() =>
    isViewerUnread(this.row(), this.snapshot().selfUser?.id ?? null),
  );
  protected readonly relativeTime = computed(() => {
    i18nRevision();
    this.now();
    const activityAt = sessionActivityTimestamp(this.row());
    return activityAt > 0 ? formatRelativeTimestamp(activityAt, { suffix: false }) : "";
  });

  constructor() {
    // Coming back from the chat, the row that opened it gets its place and the focus again.
    effect((onCleanup) => {
      const link = this.link()?.nativeElement;
      const cancel = link && presentActivityLink(this.context, this.identity(), link);
      if (cancel) {
        onCleanup(cancel);
      }
    });
  }

  protected rowClick(event: MouseEvent): void {
    const origin = event.target instanceof Element ? event.target : null;
    if (
      origin &&
      !origin.closest("a, button") &&
      document.getSelection()?.isCollapsed &&
      shouldHandleNavigationClick(event)
    ) {
      this.open(origin);
    }
  }

  protected follow(event: MouseEvent): void {
    if (event.currentTarget instanceof Element && shouldHandleNavigationClick(event)) {
      event.preventDefault();
      this.open(event.currentTarget);
    }
  }

  private open(origin: Element): void {
    const options = this.target()?.options;
    if (!options) {
      return;
    }
    if (this.face() === "chat") {
      openActivityChat(this.context, this.identity(), origin, options);
    } else {
      this.context.navigate("dashboard", options);
    }
  }
}
