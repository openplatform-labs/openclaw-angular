import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.js";
import { brandIconData } from "@ui/components/icon-data-brand.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";
import { openExternalUrlSafe } from "@ui/lib/open-external-url.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ChatActivityPillsProps } from "@ui/pages/chat/components/chat-activity-pills-types.ts";
import { visibleChatActivityPills } from "@ui/pages/chat/components/chat-activity-pills-visibility.ts";
import { chatPullRequestId } from "@ui/pages/chat/components/chat-pull-requests.ts";
import { observeIntersection, observeResize } from "../../../core/adapters/observers";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { createDocumentVisibility } from "../../../shared/content/platform";
import {
  avatarColors,
  type Glyph,
  goalPill,
  type PillView,
  progressPill,
  publicationPill,
  pullRequestPill,
} from "./activity-pill-model";
import atlasUrl from "./styles/chat-activity-pills-atlas.png" with { loader: "file" };

/** The icon of a pill. Some are drawn bolder than in the icon set, for this small size. */
@Component({
  selector: "app-activity-glyph",
  imports: [IconDirective],
  template: `
    @switch (name()) {
      @case ("spinner") {
        <span class="activity-pill__spinner"></span>
      }
      @case ("goal") {
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 13V2l8 4-8 4M20.561 10.222a9 9 0 1 1-12.55-5.29M8.002 9.997a5 5 0 1 0 8.9 2.02"
          />
        </svg>
      }
      @case ("pause") {
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14" /></svg>
      }
      @case ("bot") {
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="7" width="16" height="13" rx="2" />
          <path d="M12 3v4M9 12v3m6-3v3M1 11v5m22-5v5" />
        </svg>
      }
      @case ("filledStop") {
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor" stroke="none" />
        </svg>
      }
      @default {
        <svg [appIcon]="icon()"></svg>
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ActivityGlyph {
  readonly name = input.required<Glyph>();

  protected readonly icon = computed(() => {
    const name = this.name();
    return name === "github"
      ? brandIconData.github
      : name === "goal" || name === "filledStop" || name === "spinner"
        ? iconData.bot
        : iconData[name];
  });
}

/**
 * An address in a component's stylesheet starts from the page, which can be /chat/main/…, so the
 * picture is found from this script.
 */
const ATLAS = `url("${new URL(atlasUrl, import.meta.url).href}")`;

type PillFamily = "subagents" | "goal" | "progress" | "pull-request" | "publication";

@Component({
  selector: "button[appActivityPill]",
  imports: [ActivityGlyph],
  template: `
    @let pill = view();
    @if (flow()) {
      <span class="activity-pill__flow" aria-hidden="true">
        <span class="activity-pill__atlas" [style.--activity-pill-atlas]="atlas"></span>
      </span>
    }
    @if (agents(); as agents) {
      <span class="activity-pill__avatars" aria-hidden="true">
        @for (agent of agents; track agent.key) {
          <span
            class="activity-pill__avatar"
            [style.--subagent-avatar-hue]="agent.hue"
            [style.--avatar-bg]="agent.colors[0]"
            [style.--avatar-ink]="agent.colors[1]"
            [style.--wave-delay]="$index * 120 + 'ms'"
          >
            <app-activity-glyph name="bot" />
          </span>
        }
      </span>
    } @else {
      <span class="activity-pill__leading" aria-hidden="true">
        <span class="activity-pill__composite">
          <app-activity-glyph [name]="pill.icon" />
          @if (pill.badge; as badge) {
            <span class="activity-pill__badge" [attr.data-tone]="badge.tone">
              <app-activity-glyph [name]="badge.icon" />
            </span>
          }
        </span>
      </span>
    }
    <span #label class="activity-pill__label" [class.text-shimmer]="pill.shine">{{
      pill.label
    }}</span>
    @if (pill.count) {
      <span class="activity-pill__count">{{ pill.count }}</span>
    }
    <ng-content />
  `,
  host: {
    type: "button",
    class: "activity-pill",
    "[class.activity-pill--attention]": "view().attention",
    "[class.activity-pill--flow]": "flow()",
    "[attr.data-family]": "family()",
    "[attr.data-tone]": "view().tone ?? 'normal'",
    "[attr.data-counted]": "view().count ? 'true' : 'false'",
    "[attr.aria-haspopup]": "navigates() ? null : 'dialog'",
    "[attr.aria-label]": "accessibleLabel()",
    "[attr.title]": "accessibleLabel()",
    "(click)": "open.emit(element)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ActivityPill {
  readonly family = input.required<PillFamily>();
  readonly view = input.required<PillView>();
  readonly navigates = input(false, { transform: flag });
  readonly flow = input(false);
  /** The first of the subagents, in place of an icon. */
  readonly agents = input<readonly { key: string; hue: number; colors: readonly string[] }[]>();
  readonly open = output<HTMLButtonElement>();

  protected readonly atlas = ATLAS;
  readonly element = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
  private readonly label = viewChild.required<ElementRef<HTMLElement>>("label");
  protected readonly accessibleLabel = computed(() => {
    const { description, badge, label } = this.view();
    return (
      description ??
      (badge ? t("chat.activityPills.withBadge", { label, badge: badge.label }) : label)
    );
  });

  constructor() {
    const stops: (() => void)[] = [];
    afterNextRender(() => {
      const label = this.label().nativeElement;
      const overflow = observeScrollState(
        label,
        ({ scrollable }) => label.toggleAttribute("data-overflow", scrollable),
        true,
        false,
      );
      const texts = new MutationObserver(overflow.schedule);
      texts.observe(label, { characterData: true, childList: true, subtree: true });
      stops.push(
        overflow.disconnect,
        () => texts.disconnect(),
        // Its animations stop while it is scrolled out of the strip.
        observeIntersection([this.element], ([entry]) =>
          this.element.toggleAttribute("data-out-of-view", !entry?.isIntersecting),
        ),
      );
    });
    inject(DestroyRef).onDestroy(() => stops.forEach((stop) => stop()));
  }
}

/**
 * What goes on in the session, as a strip of pills above the composer of a phone and on the home
 * page. With `navigate` a pill opens the session instead of its page:
 *
 *     <app-chat-activity-pills composerActivities [pills]="props" />
 */
@Component({
  selector: "app-chat-activity-pills",
  imports: [ActivityPill, IconDirective],
  template: `
    <div #row class="chat-activity-pills__row">
      @if (working(); as working) {
        <button
          appActivityPill
          family="subagents"
          [view]="working.view"
          [agents]="working.agents"
          [flow]="working.flow"
          [navigates]="navigates()"
          (open)="run($event, pills().subagents!.onOpen)"
        ></button>
      }
      @if (goal(); as goal) {
        <button
          appActivityPill
          family="goal"
          [view]="goal"
          [navigates]="navigates()"
          (open)="run($event, pills().goal!.onOpen)"
        ></button>
      }
      @if (progress(); as progress) {
        <button
          appActivityPill
          family="progress"
          [view]="progress"
          [navigates]="navigates()"
          (open)="run($event, pills().progress!.onOpen)"
        ></button>
      }
      @for (row of requests(); track row.id) {
        <button
          appActivityPill
          family="pull-request"
          [view]="row.view"
          [navigates]="navigates()"
          (open)="openRequest(row.request, $event)"
        >
          @if (row.problem) {
            <span class="activity-pill__problem" aria-hidden="true"
              ><svg [appIcon]="icons.alertTriangle"></svg
            ></span>
          } @else if (requests().length === 1) {
            <span class="activity-pill__diff">
              @if (row.request.additions !== undefined) {
                <span class="activity-pill__additions">+{{ row.request.additions }}</span>
              }
              @if (row.request.deletions !== undefined) {
                <span class="activity-pill__deletions">−{{ row.request.deletions }}</span>
              }
            </span>
          }
        </button>
      }
      @if (publication(); as publication) {
        <button
          appActivityPill
          family="publication"
          [view]="publication"
          [navigates]="navigates()"
          (open)="run($event, pills().publication!.onOpen)"
        ></button>
      }
    </div>
  `,
  styleUrl: "./styles/activity-pills.css",
  // The composer finds and places the strip by these classes.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-activity-pills",
    role: "group",
    "[hidden]": "!visible()",
    "[attr.aria-label]": "label()",
    "[attr.data-presented]": "pills().presented ? 'true' : 'false'",
    "[attr.data-navigates]": "navigates() ? 'true' : null",
    "[attr.data-document-hidden]": "pageVisible() ? null : ''",
    "(keydown)": "navigate($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatActivityPills {
  readonly pills = input.required<ChatActivityPillsProps>();

  protected readonly icons = iconData;
  protected readonly label = () => t("chat.activityPills.label");
  protected readonly pageVisible = createDocumentVisibility();
  private readonly dock = inject(APPLICATION_CONTEXT, { optional: true })?.assistantDock;
  private readonly strip = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly row = viewChild.required<ElementRef<HTMLElement>>("row");
  private readonly buttons = viewChildren(ActivityPill);
  protected readonly navigates = computed(() => this.pills().navigate === true);

  /** Elsewhere than in its chat, only what still needs somebody. */
  private readonly shown = computed((): ChatActivityPillsProps => {
    const pills = this.pills();
    if (!pills.navigate) {
      return pills;
    }
    const { goal, progress, pullRequests, publication } = pills;
    const steps = progress?.card.steps;
    const { view } = publication ?? {};
    return {
      ...pills,
      goal: goal?.value.status === "complete" ? undefined : goal,
      progress:
        steps?.length && steps.every((step) => step.status === "completed") ? undefined : progress,
      pullRequests: pullRequests && {
        ...pullRequests,
        items: pullRequests.items.filter(({ state }) => state === "open" || state === "draft"),
      },
      publication:
        !view?.activity && !view?.error && view?.result?.status === "published"
          ? undefined
          : publication,
    };
  });
  protected readonly visible = computed(() => Boolean(visibleChatActivityPills(this.shown())));
  protected readonly working = computed(() => {
    const { approvalPending, subagents } = this.shown();
    const agents =
      subagents?.activities.filter(({ status }) => status === "running" || status === "waiting") ??
      [];
    if (approvalPending || agents.length === 0) {
      return undefined;
    }
    const view: PillView = {
      label: t("chat.activityPills.working", { count: String(agents.length) }),
      icon: "bot",
      shine: true,
    };
    return {
      view,
      flow: agents.length >= 10,
      agents: agents.slice(0, 3).map(({ key }) => ({
        key,
        hue: fnv1aUtf16(key) % 360,
        colors: avatarColors(key),
      })),
    };
  });
  protected readonly goal = computed((): PillView | undefined => {
    const { goal } = this.shown();
    if (!goal) {
      return undefined;
    }
    const view = goalPill(goal);
    return {
      ...view,
      description: t("chat.activityPills.goal.description", {
        status: view.label,
        objective: goal.value.objective,
      }),
    };
  });
  protected readonly progress = computed(() => {
    const { approvalPending, progress } = this.shown();
    return approvalPending || !progress ? undefined : progressPill(progress);
  });
  protected readonly requests = computed(() => {
    const { approvalPending, pullRequests } = this.shown();
    return approvalPending || !pullRequests
      ? []
      : pullRequests.items.map((request) => ({
          id: chatPullRequestId(request),
          request,
          view: pullRequestPill(request, pullRequests.status),
          problem: pullRequests.status !== "ready",
        }));
  });
  protected readonly publication = computed(() => {
    const { approvalPending, publication } = this.shown();
    return approvalPending || !publication ? undefined : publicationPill(publication.view);
  });

  constructor() {
    let schedule: (() => void) | undefined;
    const layout = () => ({
      strip: this.strip,
      pills: new Set(untracked(this.buttons).map(({ element }) => element)),
    });
    const stops: (() => void)[] = [];
    afterNextRender(() => {
      const scroll = observeScrollState(
        this.strip,
        ({ atStart, atEnd }) => {
          this.strip.toggleAttribute("data-fade-left", !atStart);
          this.strip.toggleAttribute("data-fade-right", !atEnd);
          untracked(this.pills).onLayout?.(layout());
        },
        true,
      );
      schedule = scroll.schedule;
      stops.push(scroll.disconnect, observeResize([this.row().nativeElement], scroll.schedule));
    });
    effect((onCleanup) => {
      const buttons = this.buttons().map(({ element }) => element);
      schedule?.();
      if (buttons.length > 0) {
        onCleanup(observeResize(buttons, () => schedule?.()));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      const last = layout();
      schedule = undefined;
      stops.forEach((stop) => stop());
      untracked(this.pills).onLayout?.(last, true);
    });
  }

  protected run(source: HTMLButtonElement, action: (source: HTMLButtonElement) => void): void {
    if (this.navigates()) {
      this.dock?.openHomePage();
    } else {
      action(source);
    }
  }

  protected openRequest(
    request: NonNullable<ChatActivityPillsProps["pullRequests"]>["items"][number],
    source: HTMLButtonElement,
  ): void {
    if (this.navigates()) {
      openExternalUrlSafe(request.url);
    } else {
      this.pills().pullRequests?.onOpen(request, source);
    }
  }

  protected navigate(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const buttons = this.buttons().map(({ element }) => element);
    const index = buttons.findIndex((button) => button === event.target);
    const last = buttons.length - 1;
    const next: Record<string, number> = {
      Home: 0,
      End: last,
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(last, index + 1),
    };
    const target = buttons[next[event.key] ?? -1];
    if (index < 0 || !target) {
      return;
    }
    event.preventDefault();
    target.focus({ preventScroll: true });
    const bounds = this.strip.getBoundingClientRect();
    const item = target.getBoundingClientRect();
    if (item.left < bounds.left + 20) {
      this.strip.scrollLeft -= bounds.left + 20 - item.left;
    } else if (item.right > bounds.right - 20) {
      this.strip.scrollLeft += item.right - bounds.right + 20;
    }
  }
}
