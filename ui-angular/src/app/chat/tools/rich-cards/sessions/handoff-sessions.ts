import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { HandoffDisplay } from "@ui/pages/chat/chat-sessions-yield.ts";
import type { ChatHandoffSession, HandoffSessionLinks } from "@ui/pages/chat/chat-subagent-wait.ts";
import type { ProjectedContinuationSource } from "@ui/pages/chat/chat-turn-boundary.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { useToolCardStyles } from "../../cards/tool-card-styles";

function elapsedText(elapsed: number): string {
  return formatDurationCompact(Math.max(1_000, elapsed), { includeSeconds: true }) ?? "";
}

/** How long the run waited before it went on. Draws nothing without a time. */
@Component({
  selector: "app-chat-continuation-delay",
  imports: [TranslatePipe],
  template: `
    @if (elapsed(); as elapsed) {
      <span class="chat-tool-row__detail"
        >&ngsp;<span aria-hidden="true">·</span>&ngsp;{{
          "chat.continuationDelay" | t: { duration: text(elapsed) }
        }}</span
      >
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContinuationDelay {
  readonly elapsed = input<number>();
  protected readonly text = elapsedText;

  constructor() {
    useToolCardStyles();
  }
}

/** What made a run go on: a command, a subagent or another event. */
@Component({
  selector: "app-chat-continuation-activity",
  imports: [ChatContinuationDelay, IconDirective, TranslatePipe],
  template: `
    <div class="chat-tool-msg-collapse">
      <div
        class="chat-tool-msg-summary chat-continuation-activity"
        [attr.data-source]="source()"
      >
        <span class="chat-tool-msg-summary__icon" aria-hidden="true"
          ><svg [appIcon]="icon()"></svg
        ></span>
        <span class="chat-tool-row__title">{{ "chat.continuationSource." + source() | t }}</span>
        <app-chat-continuation-delay [elapsed]="elapsed()" />
      </div>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContinuationActivity {
  readonly source = input.required<ProjectedContinuationSource>();
  readonly elapsed = input.required<number>();
  protected readonly icon = computed(() => {
    const source = this.source();
    return iconFor(source === "exec" ? "terminal" : source === "subagent" ? "bot" : "history");
  });

  constructor() {
    useToolCardStyles();
  }
}

let resumes = 0;

/** A run went on after it waited for other sessions. Opens the list of those sessions. */
@Component({
  selector: "app-chat-handoff-resume",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="chat-handoff-resume chat-tool-msg-collapse">
      @if (sessions().length > 0) {
        <button
          type="button"
          class="chat-handoff-resume__rule chat-inline-disclosure chat-tool-msg-summary"
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="id"
          (click)="open.set(!open())"
        >
          <span class="chat-tool-msg-summary__icon" aria-hidden="true"
            ><svg [appIcon]="bot"></svg
          ></span>
          <span class="chat-tool-row__title">{{ label() }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ count() }}</span>
          <span class="chat-inline-disclosure__chevron" aria-hidden="true"
            ><svg [appIcon]="chevron"></svg
          ></span>
        </button>
        @if (open()) {
          <ul class="chat-handoff-sessions" [id]="id">
            @for (session of sessions(); track session.key) {
              <li [attr.data-status]="session.status" [attr.title]="session.note">
                @if (links()?.(session.key); as target) {
                  <a [href]="target.href" (click)="follow($event, target.open)">{{
                    session.label
                  }}</a>
                } @else {
                  <span>{{ session.label }}</span>
                }
                &ngsp;<span class="chat-handoff-sessions__status">{{
                  "chat.handoffSessionStatus." + session.status | t
                }}</span>
              </li>
            }
          </ul>
        }
      } @else {
        <div class="chat-handoff-resume__rule chat-tool-msg-summary">
          <span class="chat-tool-msg-summary__icon" aria-hidden="true"
            ><svg [appIcon]="bot"></svg
          ></span>
          <span class="chat-tool-row__title">{{ label() }}</span>
        </div>
      }
    </div>
  `,
  styleUrl: "../styles/handoff-sessions.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatHandoffResume {
  readonly handoff = input.required<HandoffDisplay & { resumedAt: number }>();
  readonly sessions = input.required<readonly ChatHandoffSession[]>();
  readonly links = input<HandoffSessionLinks>();

  protected readonly id = `chat-handoff-resume-${++resumes}`;
  protected readonly open = signal(false);
  protected readonly bot = iconFor("bot");
  protected readonly chevron = iconFor("chevronDown");
  protected readonly label = computed(() => {
    const { resumedAt, yieldedAt } = this.handoff();
    return t("chat.handoffResumed", { duration: elapsedText(resumedAt - yieldedAt) });
  });
  protected readonly count = computed(() => {
    const { length } = this.sessions();
    return length === 1
      ? t("chat.handoffSessionsOne")
      : t("chat.handoffSessions", { count: String(length) });
  });

  constructor() {
    useToolCardStyles();
  }

  protected follow(event: MouseEvent, open: () => void): void {
    handleNavigationClick(event, open);
  }
}
