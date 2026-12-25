import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { afterRender } from "../viewers/after-render";
import type { SessionDiff } from "./session-diff";
import { SessionDiffFile } from "./session-diff-file";
import type { SessionDiffValue } from "./session-diff-model";
import { SessionDiffDesktopSummary, SessionDiffSummary } from "./session-diff-summary";
import { SessionDiffTree } from "./session-diff-tree";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** From this width on, "auto" shows the lines before and after side by side. */
const SPLIT_MIN_WIDTH = 860;

const columnWidth = (counts: readonly number[]): string =>
  `${Math.max(2, ...counts.map((count) => String(count).length + 1))}ch`;

/** The changes, on the desktop with a tree of the files. Source: session-diff-result-view.tsx. */
@Component({
  selector: "app-session-diff-reader",
  imports: [
    IconDirective,
    PanelEmptyState,
    SessionDiffDesktopSummary,
    SessionDiffFile,
    SessionDiffSummary,
    SessionDiffTree,
    TranslatePipe,
  ],
  templateUrl: "./session-diff-reader.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffReader {
  readonly diff = input.required<SessionDiff>();
  readonly value = input.required<SessionDiffValue>();

  private readonly injector = inject(Injector);
  private readonly summary = viewChild(SessionDiffDesktopSummary);
  private readonly search = viewChild<ElementRef<HTMLInputElement>>("search");
  private readonly files = viewChild<ElementRef<HTMLElement>>("files");

  protected readonly icons = {
    empty: iconData.fileDiff,
    open: iconData.chevronDown,
    up: iconData.chevronUp,
  };
  protected readonly result = computed(() => this.value().result);
  /** Nothing can be shown, not even another scope. */
  protected readonly unavailable = computed(() => {
    const { unavailableReason } = this.result();
    return unavailableReason === "not_git"
      ? t("chat.sessionDiff.notGit")
      : unavailableReason === "unknown_session"
        ? t("chat.sessionDiff.unknownSession")
        : null;
  });
  protected readonly isEmpty = computed(
    () =>
      this.result().unavailableReason !== "workspace_stopped" && this.result().truncated !== true,
  );
  /** The counts of all files stand in the same columns. */
  protected readonly addWidth = computed(() =>
    columnWidth(this.result().files.map((file) => file.additions)),
  );
  protected readonly delWidth = computed(() =>
    columnWidth(this.result().files.map((file) => file.deletions)),
  );
  protected readonly footer = computed(() => {
    const { aheadCount, baseRef, branch } = this.result();
    return aheadCount && baseRef
      ? t("chat.sessionDiff.commitsAhead", { count: String(aheadCount), base: baseRef })
      : (branch ?? baseRef ?? t("chat.sessionDiff.allChanges"));
  });

  constructor() {
    createResizeObserver(
      () => {
        const files = this.files()?.nativeElement;
        return files && this.diff().desktop() && this.diff().active() ? [files] : [];
      },
      ([entry]) => this.diff().setWide((entry?.contentRect.width ?? 0) >= SPLIT_MIN_WIDTH),
    );
  }

  protected openSearch(): void {
    this.diff().openTreeSearch();
    void afterRender(this.injector).then(() => this.search()?.nativeElement.focus());
  }

  protected closeSearch(): void {
    this.diff().closeTreeSearch();
    void afterRender(this.injector).then(() => this.summary()?.focusSearch());
  }

  protected openScope(event: Event, placement: "bottom-start" | "top-start"): void {
    this.diff().openMenu(event, {
      kind: "scope",
      active: this.diff().scope(),
      result: this.result(),
      placement,
    });
  }
}
