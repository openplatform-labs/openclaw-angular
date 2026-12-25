import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  createEnvironmentInjector,
  Directive,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { createSessionRunVisibility } from "@ui/components/session-run-visibility-controller.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { Tooltip } from "../floating/tooltip.directive";
import { SessionCssIcon } from "./session-css-icon";

export type SessionRunVisibility = typeof createSessionRunVisibility;
/** Give it to a glyph in a `.session-row-host` of the sidebar: outside the view it stands still. */
export const sessionRunVisibility: SessionRunVisibility = createSessionRunVisibility;

@Directive({
  selector: "[appSessionRunIndicator]",
  host: { "[class.session-run-indicator--offscreen]": "offscreen()" },
})
export class SessionRunIndicator {
  readonly visibility = input<SessionRunVisibility | undefined>(undefined, {
    alias: "appSessionRunIndicator",
  });
  protected readonly offscreen = signal(false);

  constructor() {
    const element = inject<ElementRef<Element>>(ElementRef).nativeElement;
    const parent = inject(EnvironmentInjector);
    effect((onCleanup) => {
      const createVisibility = this.visibility();
      this.offscreen.set(false);
      if (!createVisibility) {
        return;
      }
      const owner = createEnvironmentInjector([], parent);
      onCleanup(() => owner.destroy());
      untracked(() =>
        owner.runInContext(() => createVisibility((hidden) => this.offscreen.set(hidden)))(element),
      );
    });
  }
}

/** Something is new. It lies on the corner of a glyph. */
@Component({
  selector: ".session-glyph__badge--unread",
  template: "",
  host: { class: "session-glyph__badge", role: "img", "[attr.aria-label]": "label()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionUnreadBadge {
  protected readonly label = () => t("sessionsView.unread");
}

/** The session waits for the next message of the user. */
@Component({
  selector: "app-session-message-wait-icon",
  imports: [SessionCssIcon],
  template: `<i [appSessionCssIcon]="'pause'" [size]="15" [stroke]="1.75"></i>`,
  host: { role: "img", "[attr.aria-label]": "label()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMessageWaitIcon {
  protected readonly label = () => t("chat.waitingForMessage");
}

/**
 * The icon or picture of a session, agent or page with a ring while it runs:
 *
 *     <app-session-glyph circular [running]="agent.activeNow">
 *       <openclaw-agent-identity-avatar [agent]="agent" />
 *     </app-session-glyph>
 *     <app-session-glyph bare [running]="true" [queued]="true" />
 */
@Component({
  selector: "app-session-glyph",
  imports: [NgTemplateOutlet, SessionRunIndicator, SessionUnreadBadge, Tooltip],
  template: `
    @if (running() && runningLabel()) {
      <span
        class="session-glyph"
        [class.session-glyph--circular]="circular()"
        [class.session-glyph--running]="running()"
        [class.session-glyph--bare]="bare()"
        [appTooltip]="runningLabel()"
        [appTooltipOptions]="{ describe: false }"
      >
        <ng-container [ngTemplateOutlet]="parts" />
      </span>
    } @else {
      <span
        class="session-glyph"
        [class.session-glyph--circular]="circular()"
        [class.session-glyph--running]="running()"
        [class.session-glyph--bare]="bare()"
      >
        <ng-container [ngTemplateOutlet]="parts" />
      </span>
    }
    <ng-template #parts>
      <span class="session-glyph__content"><ng-content /></span>
      @if (running()) {
        @if (ring() === "pair") {
          <svg
            class="session-glyph__trace"
            viewBox="-16 -11 32 22"
            role="img"
            [class.session-glyph__trace--queued]="queued()"
            [attr.aria-label]="label()"
          >
            <path class="session-glyph__trace-track" [attr.d]="tracePath" />
            <path
              class="session-glyph__trace-run"
              pathLength="100"
              [appSessionRunIndicator]="runVisibility()"
              [attr.d]="tracePath"
            />
          </svg>
        } @else {
          <span
            class="session-glyph__ring"
            role="img"
            [class.session-glyph__ring--queued]="queued()"
            [appSessionRunIndicator]="runVisibility()"
            [attr.aria-label]="label()"
          ></span>
        }
      }
      @if (unread()) {
        <span class="session-glyph__badge--unread"></span>
      }
    </ng-template>
  `,
  styleUrl: "./styles/session-glyph.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGlyph {
  readonly running = input(false, { transform: booleanAttribute });
  /** The run waits for its turn: the ring stands still. */
  readonly queued = input(false, { transform: booleanAttribute });
  /** What the running session does. It is also shown as a tooltip. */
  readonly runningLabel = input<string>();
  readonly circular = input(false, { transform: booleanAttribute });
  /** Without content: the ring alone is smaller. */
  readonly bare = input(false, { transform: booleanAttribute });
  readonly unread = input(false, { transform: booleanAttribute });
  /** "pair" runs around an owner chip with a second disc. */
  readonly ring = input<"circle" | "pair">("circle");
  readonly runVisibility = input<SessionRunVisibility>();

  protected readonly tracePath = "M0 -9.165A10 10 0 1 1 0 9.165A10 10 0 1 1 0 -9.165Z";
  protected readonly label = computed(
    () =>
      this.runningLabel() ??
      t(this.queued() ? "sessionsView.statusQueued" : "sessionsView.activeRun"),
  );
}
