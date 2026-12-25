import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ThemeMascot, ThemeWorkingIndicator } from "@openclaw/gateway-protocol/theme";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ChatItem } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatSubagentWait } from "@ui/pages/chat/chat-subagent-wait.ts";
import { selectWorkingClawSurprise } from "@ui/pages/chat/components/chat-working-indicator-surprise.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { themeBranding } from "../../../shared/brand/theme-branding";
import { WorkingPhrase } from "../../../shared/brand/working-phrase";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { iconFor } from "../../../shared/ui/icons";
import { ChatRetryStatus } from "./chat-retry-status";
import { outputTokensLabel, WorkingBrandGlyph } from "./working-brand-glyph";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatToolLabelsEnglish);

export type ReadingIndicatorItem = Extract<ChatItem, { kind: "reading-indicator" }>;

export type ChatWorkingIndicatorOptions = {
  bubbleMode?: boolean;
  bubbleActivityActive?: boolean;
  mascot?: ThemeMascot;
  workingIndicator?: ThemeWorkingIndicator;
  workingPhrases?: readonly string[];
  waitingApproval?: boolean;
  waitingSubagents?: ChatSubagentWait;
  runningSubagents?: number;
  onOpenSubagents?: () => void;
  startupLabel?: string;
  retryAt?: number;
  outputTokens?: number | null;
  presentation?: "standalone" | "continuation";
};

const CONTINUED_CLAW_WINDOW_MS = 400;
let clawRetiredAt = Number.NEGATIVE_INFINITY;

/** One line about the running agent: what it waits for, its tokens, its time, its subagents. */
@Component({
  selector: "app-working-status",
  imports: [
    ChatRetryStatus,
    ElapsedTime,
    IconDirective,
    TranslatePipe,
    WorkingBrandGlyph,
    WorkingPhrase,
  ],
  templateUrl: "./working-status.html",
  // In the order of the source, because the moves replace the animation of the claw at rest.
  styleUrls: [
    "./styles/working-indicator.css",
    "./styles/working-claw.css",
    "./styles/working-claw-moves.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkingStatus {
  readonly part = input.required<ReadingIndicatorItem>();
  readonly options = input.required<ChatWorkingIndicatorOptions>();

  /** The line only moved to another place, so it does not appear a second time. */
  protected readonly continued = performance.now() - clawRetiredAt < CONTINUED_CLAW_WINDOW_MS;
  protected readonly branding = themeBranding();
  protected readonly claw = iconFor("workingClaw");
  protected readonly waitingApproval = computed(() => this.options().waitingApproval === true);
  protected readonly working = computed(() => {
    const { waitingSubagents, startupLabel } = this.options();
    return !this.waitingApproval() && !waitingSubagents && !startupLabel;
  });
  protected readonly continuation = computed(() => this.options().presentation === "continuation");
  protected readonly indicator = computed((): ThemeWorkingIndicator => {
    const { workingIndicator, mascot } = this.options();
    if (workingIndicator) {
      return workingIndicator;
    }
    if (mascot !== undefined) {
      return mascot === "none" ? "dots" : "claw";
    }
    return this.branding().workingIndicator;
  });
  protected readonly glyphClass = computed(() => {
    const indicator = this.indicator();
    return indicator === "dots"
      ? "chat-reading-indicator--neutral"
      : indicator === "brand"
        ? "chat-reading-indicator--brand"
        : selectWorkingClawSurprise(this.part().key, { eligible: this.working() });
  });
  protected readonly statusLabel = computed(() =>
    this.waitingApproval()
      ? t("chat.waitingForApproval")
      : this.options().startupLabel || t("common.working"),
  );
  protected readonly tokens = computed(() => {
    const { outputTokens } = this.options();
    return outputTokens == null ? undefined : outputTokensLabel(outputTokens);
  });
  protected readonly subagentsLabel = computed(() => {
    const running = this.options().runningSubagents ?? 0;
    if (running === 0) {
      return undefined;
    }
    return running === 1
      ? t("chat.subagentsRunningOne")
      : t("chat.subagentsRunning", { count: String(running) });
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clawRetiredAt = performance.now();
    });
  }
}
