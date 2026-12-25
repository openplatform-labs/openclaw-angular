import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
} from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionDiffMode } from "@ui/pages/chat/components/session-diff-preferences.ts";
import { totalDiffStat } from "@ui/pages/chat/components/session-diff-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { DiffStatChips } from "../../tools/cards/diff-stat-chips";
import type { SessionDiff } from "./session-diff";
import { sessionDiffIcons } from "./session-diff-icons";
import type { SessionDiffSyncData } from "./session-diff-model";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const NEXT_MODE: Readonly<Record<SessionDiffMode, SessionDiffMode>> = {
  auto: "unified",
  unified: "split",
  split: "auto",
};

/** The bar above the review on the desktop. Source: DesktopSummary in session-diff-chrome.tsx. */
@Component({
  selector: "app-session-diff-desktop-summary",
  imports: [DiffStatChips, IconDirective, TextOverflowDirective, Tooltip, TranslatePipe],
  template: `
    @let view = diff();
    <div class="session-diff__summary session-panel-rail" data-presentation="desktop">
      <div class="session-diff__tools">
        <div class="session-diff__navigation session-panel-rail__group">
          <button
            type="button"
            class="session-panel-rail__button"
            [appTooltip]="'chat.sessionDiff.fileTreeTooltip' | t"
            [attr.aria-label]="'chat.sessionDiff.fileTree' | t"
            [attr.aria-pressed]="view.treeOpen()"
            (click)="view.toggleTree()"
          >
            <svg [appIcon]="icons.tree"></svg>
          </button>
          <button
            #searchButton
            type="button"
            class="session-panel-rail__button"
            [title]="'chat.sessionDiff.searchFiles' | t"
            [attr.aria-label]="'chat.sessionDiff.searchFiles' | t"
            [attr.aria-pressed]="view.treeSearchOpen()"
            (click)="search.emit()"
          >
            <svg [appIcon]="icons.search"></svg>
          </button>
          <span class="session-panel-rail__separator" aria-hidden="true"></span>
          <button
            type="button"
            class="session-panel-rail__button session-diff__refresh"
            [title]="'chat.sessionDiff.refresh' | t"
            [attr.aria-label]="'chat.sessionDiff.refresh' | t"
            [disabled]="view.isLoading()"
            (click)="view.refreshCollapsed()"
          >
            <svg [appIcon]="icons.refresh"></svg>
          </button>
        </div>
        <div class="session-diff__actions session-panel-rail__group">
          <button
            type="button"
            class="session-panel-rail__button session-diff__jump"
            aria-haspopup="menu"
            [appTooltip]="'chat.sessionDiff.jumpToFile' | t"
            [attr.aria-label]="'chat.sessionDiff.jumpToFile' | t"
            [disabled]="!hasFiles()"
            (click)="openJump($event)"
          >
            <svg [appIcon]="icons.jump"></svg>
          </button>
          <div #secondary class="session-diff__secondary">
            <button
              type="button"
              class="session-panel-rail__button"
              [appTooltip]="'chat.sessionDiff.wrapLines' | t"
              [attr.aria-label]="'chat.sessionDiff.wrapLines' | t"
              [attr.aria-pressed]="view.wrap()"
              (click)="view.run({ kind: 'toggle-wrap' })"
            >
              <svg [appIcon]="icons.wrap"></svg>
            </button>
            <button
              type="button"
              class="session-panel-rail__button"
              [appTooltip]="expandLabel()"
              [attr.aria-label]="expandLabel()"
              [attr.aria-pressed]="view.isAllExpanded()"
              [disabled]="!hasFiles()"
              (click)="view.run({ kind: view.isAllExpanded() ? 'collapse-all' : 'expand-all' })"
            >
              <svg [appIcon]="view.isAllExpanded() ? icons.collapse : icons.expand"></svg>
            </button>
            <button
              type="button"
              class="session-panel-rail__button"
              [appTooltip]="modeLabel()"
              [attr.aria-label]="modeLabel()"
              [attr.aria-pressed]="view.mode() === 'split'"
              (click)="view.run({ kind: 'mode', value: nextMode() })"
            >
              <svg [appIcon]="icons.split"></svg>
            </button>
          </div>
          <button
            type="button"
            class="session-panel-rail__button session-diff__toolbar-icon"
            aria-haspopup="menu"
            [appTooltip]="'chat.sessionDiff.viewOptionsTooltip' | t"
            [attr.aria-label]="'chat.sessionDiff.viewOptions' | t"
            (click)="openView($event)"
          >
            <svg [appIcon]="icons.more"></svg>
          </button>
        </div>
      </div>
      <div class="session-diff__scope-group session-panel-rail__group">
        <button
          type="button"
          class="session-diff__scope session-panel-rail__button session-panel-rail__button--labelled"
          aria-haspopup="menu"
          [attr.aria-label]="'chat.sessionDiff.scopeMenu' | t"
          [attr.aria-description]="view.scopeTitle()"
          (click)="openScope($event)"
        >
          <span appTextOverflow>{{ view.scopeTitle() }}</span>
          <svg class="session-panel-rail__chevron" [appIcon]="icons.open"></svg>
        </button>
        @if (!result().unavailableReason) {
          <app-diff-stat-chips
            [stat]="{ added: result().additions, removed: result().deletions }"
          />
        }
      </div>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffDesktopSummary {
  readonly diff = input.required<SessionDiff>();
  readonly result = input.required<SessionsDiffResult>();
  /** Show the search above the tree. */
  readonly search = output();

  private readonly searchButton = viewChild.required<ElementRef<HTMLButtonElement>>("searchButton");
  private readonly secondary = viewChild.required<ElementRef<HTMLElement>>("secondary");

  protected readonly icons = {
    collapse: sessionDiffIcons.collapseAll,
    expand: sessionDiffIcons.expandAll,
    jump: sessionDiffIcons.jump,
    more: iconData.moreHorizontal,
    open: iconData.chevronDown,
    refresh: iconData.refresh,
    search: iconData.search,
    split: iconData.columns2,
    tree: iconData.panelLeft,
    wrap: iconData.wrapText,
  };
  protected readonly hasFiles = computed(() => this.result().files.length > 0);
  protected readonly nextMode = computed(() => NEXT_MODE[this.diff().mode()]);
  protected readonly modeLabel = computed(() =>
    t("chat.sessionDiff.cycleMode", { mode: this.diff().mode() }),
  );
  protected readonly expandLabel = computed(() =>
    t(this.diff().isAllExpanded() ? "chat.sessionDiff.collapseAll" : "chat.sessionDiff.expandAll"),
  );

  focusSearch(): void {
    this.searchButton().nativeElement.focus({ preventScroll: true });
  }

  protected openJump(event: Event): void {
    this.diff().openMenu(event, {
      kind: "jump",
      paths: this.result().files.map((file) => file.path),
      selected: this.diff().selectedPath(),
    });
  }

  protected openView(event: Event): void {
    const diff = this.diff();
    diff.openMenu(event, {
      kind: "view",
      desktop: true,
      compact: getComputedStyle(this.secondary().nativeElement).display === "none",
      allExpanded: diff.isAllExpanded(),
      hasFiles: this.hasFiles(),
      split: diff.split(),
      wrap: diff.wrap(),
      mode: diff.mode(),
      wordDiffs: diff.wordDiffs(),
      sync: diff.syncData() ?? undefined,
    });
  }

  protected openScope(event: Event): void {
    this.diff().openMenu(event, {
      kind: "scope",
      active: this.diff().scope(),
      result: this.result(),
      desktop: true,
      placement: "bottom-end",
    });
  }
}

/** The bar above the review where the panel is not told how much room it has. */
@Component({
  selector: "app-session-diff-summary",
  imports: [Button, DiffStatChips, IconButton, IconDirective, TextOverflowDirective, TranslatePipe],
  template: `
    @let view = diff();
    <div class="session-diff__summary">
      <span class="session-diff__branch" [title]="title()">
        <svg [appIcon]="icons.branch"></svg>
        <span appTextOverflow class="session-diff__branch-label">{{ branch() }}</span>
      </span>
      @if (stat(); as stat) {
        <app-diff-stat-chips [stat]="stat" />
      }
      <span class="session-diff__summary-spacer"></span>
      @if (view.syncData(); as sync) {
        <button
          appButton
          type="button"
          kind="ghost"
          size="sm"
          class="session-diff__toolbar-button"
          aria-haspopup="menu"
          (click)="openSync($event, sync)"
        >
          {{ "chat.sessionDiff.sync" | t }} <svg [appIcon]="icons.open"></svg>
        </button>
      }
      <button
        appIconButton
        type="button"
        class="session-diff__toolbar-icon"
        aria-haspopup="menu"
        [size]="28"
        [icon]="icons.more"
        [label]="'chat.sessionDiff.viewOptions' | t"
        [tooltip]="'chat.sessionDiff.viewOptionsTooltip' | t"
        (click)="openView($event)"
      ></button>
      <button
        appIconButton
        type="button"
        class="session-diff__refresh"
        [size]="28"
        [icon]="icons.refresh"
        [label]="'chat.sessionDiff.refresh' | t"
        [disabled]="view.isLoading()"
        (click)="view.reload()"
      ></button>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffSummary {
  readonly diff = input.required<SessionDiff>();
  readonly result = input.required<SessionsDiffResult>();

  protected readonly icons = {
    branch: iconData.gitBranch,
    more: iconData.moreHorizontal,
    open: iconData.chevronDown,
    refresh: iconData.refresh,
  };
  protected readonly branch = computed(() => {
    const { baseRef, branch } = this.result();
    return baseRef && branch && baseRef !== branch
      ? `${baseRef} → ${branch}`
      : (branch ?? baseRef ?? "");
  });
  protected readonly title = computed(() =>
    [this.branch(), this.result().root].filter(Boolean).join("\n"),
  );
  protected readonly stat = computed(() =>
    this.result().unavailableReason === "workspace_stopped"
      ? null
      : totalDiffStat(this.result().files),
  );

  protected openSync(event: Event, data: SessionDiffSyncData): void {
    this.diff().openMenu(event, { kind: "sync", ...data });
  }

  protected openView(event: Event): void {
    const diff = this.diff();
    diff.openMenu(event, {
      kind: "view",
      split: diff.split(),
      wrap: diff.wrap(),
      sync: diff.syncData() ?? undefined,
    });
  }
}
