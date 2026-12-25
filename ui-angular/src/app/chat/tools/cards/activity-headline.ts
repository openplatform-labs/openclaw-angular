import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { resolveToolDisplayIcon } from "@ui/lib/chat/tool-display-icon.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PluginToolIcons } from "@ui/pages/chat/chat-tool-icon-controller.ts";
import type { ActivityHeadline } from "@ui/pages/chat/components/chat-activity-headline-selection.ts";
import { createInterval } from "../../../core/adapters/timers";
import { parkedSignal } from "../../../core/adapters/owner-signal";
import { injectPresented } from "./presented";
import { useToolCardStyles } from "./tool-card-styles";
import { ChatToolIcon } from "./tool-icon";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** A new headline waits this long for a better one, */
const SETTLE_MS = 200;
/** but the first one appears after this time at the latest, and each stays this long. */
const HOLD_MS = 1_000;

type Selection = {
  readonly scope: string;
  readonly key: string | undefined;
  readonly shownAt: number;
  readonly candidate: string | undefined;
  readonly candidateAt: number;
  readonly pendingAt: number | undefined;
  readonly nextAt: number | undefined;
  readonly active: boolean;
  readonly revealed: boolean;
  readonly pending: boolean;
};

/** Give getters that read signals. */
export type ActivityHeadlineSource = {
  /** Another scope starts afresh: another run, group or segment. */
  readonly scope: string;
  readonly activity: ActivityHeadline | undefined;
  /** The current state of a headline that is still shown but no longer the newest. */
  readonly resolveActivity?: (key: string) => ActivityHeadline | undefined;
  readonly active: boolean;
};

/** Keeps the headline of a running group readable while tools start and end quickly. */
export function createActivityHeadlinePresentation(source: ActivityHeadlineSource) {
  const presented = injectPresented();
  const tick = signal(0);
  const resolve = (key: string) =>
    source.activity?.key === key ? source.activity : source.resolveActivity?.(key);
  const selection = linkedSignal<number, Selection>({
    source: tick,
    computation: (_tick, last) => {
      const previous = last?.value;
      const active = presented();
      const { scope } = source;
      const current = source.activity;
      const now = Date.now();
      const held = previous?.key ? resolve(previous.key) : undefined;
      const same = previous?.scope === scope;
      const candidateAt = same && previous.candidate === current?.key ? previous.candidateAt : now;
      const pendingAt = same ? (previous.pendingAt ?? now) : now;
      const urgent = current?.status === "failed" || current?.status === "blocked";
      const initialDeadline = Math.min(candidateAt + SETTLE_MS, pendingAt + HOLD_MS);
      const pending =
        active && source.active && !urgent && !(same && previous.revealed) && now < initialDeadline;
      const nextAt = Math.max((previous?.shownAt ?? now) + HOLD_MS, initialDeadline);
      const keep = Boolean(
        !pending &&
        active &&
        source.active &&
        previous?.active &&
        same &&
        held !== undefined &&
        current !== undefined &&
        !urgent &&
        held.key !== current.key &&
        now < nextAt,
      );
      return {
        scope,
        key: pending ? undefined : keep ? previous?.key : current?.key,
        shownAt: keep || (same && previous.key === current?.key) ? (previous?.shownAt ?? now) : now,
        candidate: current?.key,
        candidateAt,
        pendingAt: pending || keep ? pendingAt : undefined,
        nextAt: pending ? initialDeadline : keep ? nextAt : undefined,
        active,
        revealed: (same && previous.revealed) || (active && !pending),
        pending,
      };
    },
  });
  createInterval(
    () => tick.update((value) => value + 1),
    () => {
      const { nextAt } = selection();
      return nextAt === undefined ? undefined : Math.max(1, nextAt - Date.now());
    },
  );
  return {
    selected: parkedSignal(() => {
      const { key } = selection();
      return key ? resolve(key) : undefined;
    }, presented),
    pending: computed(() => selection().pending),
  };
}
export type ActivityHeadlinePresentation = ReturnType<typeof createActivityHeadlinePresentation>;

/** The icon, the text and the outcomes in the row of an activity group. */
@Component({
  selector: "app-chat-activity-headline",
  imports: [ChatToolIcon],
  template: `
    @if (bubbleMode()) {
      <span class="chat-bubble-dots chat-bubble-dots--working" aria-hidden="true"
        ><span></span><span></span><span></span
      ></span>
    } @else {
      <span
        class="chat-activity-group__icon"
        [attr.role]="name() ? 'img' : null"
        [attr.aria-label]="name()"
        [attr.aria-hidden]="name() ? null : 'true'"
      >
        <openclaw-chat-tool-icon [name]="icon()" [tool]="tool()" />
      </span>
    }
    <span class="chat-tool-disclosure__content">
      @if (activity()?.title || !bubbleMode()) {
        <span
          class="chat-activity-group__label"
          [class.chat-activity-group__label--live]="activity()?.title"
          [class.chat-activity-group__label--running]="running()"
          [class.text-shimmer]="running()"
          >{{ activity()?.title || summary() }}</span
        >
      }
    </span>
    @if (activity()?.title) {
      @if (ending(); as ending) {
        <span class="chat-activity-group__outcome">{{ ending }}</span>
      }
      @for (outcome of outcomes(); track $index) {
        <span class="chat-activity-group__outcome">{{ outcome }}</span>
      }
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatActivityHeadline {
  /** Three moving dots instead of an icon, for a bubble that works. */
  readonly bubbleMode = input(false);
  readonly activity = input.required<ActivityHeadline | undefined>();
  /** Shown while there is no headline. */
  readonly summary = input.required<string>();
  readonly pluginToolIcons = input<PluginToolIcons>();
  readonly outcomes = input<readonly string[]>([]);

  protected readonly name = computed(() => {
    const activity = this.activity();
    return activity?.compaction ? undefined : activity?.name;
  });
  protected readonly icon = computed(() => {
    const activity = this.activity();
    const name = this.name();
    return name
      ? activity?.commandBearing
        ? "squareTerminal"
        : resolveToolDisplayIcon(name)
      : activity?.compaction
        ? "layers"
        : "listCollapse";
  });
  protected readonly tool = computed(() => {
    const toolName = this.name();
    return toolName ? { toolName, pluginToolIcons: this.pluginToolIcons() } : undefined;
  });
  protected readonly running = computed(() => this.activity()?.status === "running");
  protected readonly ending = computed(() => {
    const status = this.activity()?.status;
    return status === "failed" || status === "skipped" ? t(`chat.toolCards.${status}`) : undefined;
  });

  constructor() {
    useToolCardStyles();
  }
}
