import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { observeResize } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { IconButton } from "../../../shared/ui/icon-button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { DiffStatChips } from "../../tools/cards/diff-stat-chips";
import type { SessionDiff } from "./session-diff";
import { SessionDiffFile } from "./session-diff-file";
import type { SessionDiffValue } from "./session-diff-model";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** The bar of the review on a phone. It stays while the changes load. */
@Component({
  selector: "app-session-diff-mobile-rail",
  imports: [IconButton, IconDirective, TextOverflowDirective, TranslatePipe],
  template: `
    @let view = diff();
    <div class="session-diff-mobile__rail">
      <button
        type="button"
        class="session-diff__scope"
        aria-haspopup="menu"
        [attr.aria-label]="'chat.sessionDiff.scopeMenu' | t"
        [attr.aria-description]="view.scopeTitle()"
        (click)="openScope($event)"
      >
        <span appTextOverflow [title]="view.scopeTitle()">{{ view.scopeTitle() }}</span>
        <svg [appIcon]="icons.open"></svg>
      </button>
      <button
        appIconButton
        type="button"
        class="session-diff__refresh"
        [icon]="icons.refresh"
        [label]="'chat.sessionDiff.refresh' | t"
        [tooltip]="false"
        [disabled]="view.isLoading() || !view.inputs.loader()"
        (click)="view.reload()"
      ></button>
      <button
        appIconButton
        type="button"
        class="session-diff__toolbar-icon"
        aria-haspopup="menu"
        [icon]="icons.more"
        [label]="'chat.sessionDiff.viewOptions' | t"
        [tooltip]="'chat.sessionDiff.viewOptionsTooltip' | t"
        (click)="openView($event)"
      ></button>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffMobileRail {
  readonly diff = input.required<SessionDiff>();
  protected readonly icons = {
    more: iconData.moreHorizontal,
    open: iconData.chevronDown,
    refresh: iconData.refresh,
  };

  protected openScope(event: Event): void {
    const diff = this.diff();
    diff.openMenu(event, {
      kind: "scope",
      active: diff.scope(),
      result: diff.value()?.result ?? null,
      mobile: true,
      placement: "bottom-start",
    });
  }

  protected openView(event: Event): void {
    const diff = this.diff();
    diff.openMenu(event, {
      kind: "view",
      mobile: true,
      split: diff.split(),
      wrap: diff.wrap(),
      sync: diff.syncData() ?? undefined,
      canOpenSync: Boolean(diff.inputs.onOpenMobilePage()),
    });
  }
}

/** The changes on a phone. Source: MobileResultBody in session-diff-result-view.tsx. */
@Component({
  selector: "app-session-diff-mobile-reader",
  imports: [DiffStatChips, IconDirective, PanelEmptyState, SessionDiffFile, TranslatePipe],
  template: `
    @let result = value().result;
    @let reason = result.unavailableReason;
    <div
      class="session-diff-mobile__body"
      [attr.data-at-start]="edges().atStart"
      [attr.data-at-end]="edges().atEnd"
    >
      <div #viewport class="session-diff-mobile__scroll">
        <div #content>
          @if (reason === "not_git" || reason === "unknown_session") {
            <div class="session-diff__note">
              {{
                (reason === "not_git"
                  ? "chat.sessionDiff.notGit"
                  : "chat.sessionDiff.unknownSession"
                ) | t
              }}
            </div>
          } @else {
            <div class="session-diff-mobile__summary">
              @if (result.branch || result.baseRef) {
                <div class="session-diff-mobile__branch" [title]="result.root ?? ''">
                  <svg [appIcon]="icons.branch"></svg>
                  <span>
                    @if (result.baseRef && result.baseRef !== result.branch) {
                      <small [title]="result.baseRef"
                        ><bdi>{{ result.baseRef }}</bdi></small
                      >
                    }
                    @if (result.branch; as branch) {
                      <span [title]="branch"
                        ><bdi>{{ branch }}</bdi></span
                      >
                    }
                  </span>
                </div>
              }
              <div class="session-diff-mobile__counts">
                @if (!reason) {
                  <app-diff-stat-chips
                    [stat]="{ added: result.additions, removed: result.deletions }"
                  />
                }
                @if (ahead(); as count) {
                  <small>{{ "chat.sessionDiff.mobileAhead" | t: { count } }}</small>
                }
              </div>
            </div>
          }
          @if (reason === "workspace_stopped") {
            <div class="session-diff__note">{{ "chat.sessionDiff.workspaceStopped" | t }}</div>
          }
          @if (reason === "unknown_commit") {
            <div class="session-diff__note">{{ "chat.sessionDiff.unknownCommit" | t }}</div>
          } @else {
            <div class="session-diff__files">
              @for (entry of value().views; track entry.source) {
                <section [appSessionDiffFile]="entry" [diff]="diff()" [result]="result"></section>
              } @empty {
                @if (!reason && !result.truncated) {
                  <app-panel-empty-state
                    presentation="mobile"
                    [icon]="icons.empty"
                    [heading]="'chat.sessionDiff.emptyTitle' | t"
                    [description]="'chat.sessionDiff.mobileEmpty' | t"
                  />
                }
              }
            </div>
          }
          @if (result.truncated) {
            <div class="session-diff__note">{{ "chat.sessionDiff.truncatedResult" | t }}</div>
          }
          @if (result.commits?.length; as count) {
            <button
              type="button"
              class="session-diff-mobile__commits"
              aria-haspopup="menu"
              (click)="openCommits($event)"
            >
              <svg [appIcon]="icons.history"></svg>
              {{ "chat.sessionDiff.mobileCommitCount" | t: { count: "" + count } }}
              <svg [appIcon]="icons.up"></svg>
            </button>
          }
        </div>
      </div>
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffMobileReader {
  readonly diff = input.required<SessionDiff>();
  readonly value = input.required<SessionDiffValue>();

  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>("viewport");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  protected readonly icons = {
    branch: iconData.gitBranch,
    empty: iconData.fileDiff,
    history: iconData.history,
    up: iconData.chevronUp,
  };
  protected readonly edges = signal({ atStart: true, atEnd: true });
  protected readonly ahead = computed(() => {
    const { aheadCount } = this.value().result;
    return aheadCount == null ? null : String(aheadCount);
  });

  constructor() {
    afterRenderEffect((onCleanup) => {
      const release = this.diff().inputs.onScrollPortRef()?.(this.viewport().nativeElement);
      if (release) {
        onCleanup(release);
      }
    });
    afterRenderEffect((onCleanup) => {
      if (!this.diff().active()) {
        return;
      }
      const observation = observeScrollState(this.viewport().nativeElement, ({ atStart, atEnd }) =>
        this.edges.set({ atStart, atEnd }),
      );
      // Files open and close under the same viewport.
      const stop = observeResize([this.content().nativeElement], () => observation.schedule());
      onCleanup(() => {
        stop();
        observation.disconnect();
      });
    });
  }

  protected openCommits(event: Event): void {
    this.diff().openMenu(event, {
      kind: "scope",
      active: this.diff().scope(),
      result: this.value().result,
      mobile: true,
      placement: "top-start",
    });
  }
}
