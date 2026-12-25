import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import type { SessionProcessSummary } from "@openclaw/gateway-protocol/schema/session-processes";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import { ScrollPortDirective } from "../../side-panel/region/mobile-panel-launcher";
import type { ProcessesPresentation } from "./chat-processes-presentation";
import {
  canStopProcess,
  hasElapsed,
  ProcessError,
  processStatus,
  ProcessStopButton,
} from "./process-parts";

export type ScrollPosition = { left: number; top: number };
type ScrollPort = (element: HTMLElement) => () => void;

/** What a process printed. It returns to the place where the reader left it. */
@Component({
  selector: "div[appProcessOutput]",
  imports: [NgTemplateOutlet, PanelEmptyState, TranslatePipe],
  template: `
    @let process = row();
    <ng-template #notes>
      <p class="chat-processes__note">{{ "chat.processesPanel.retention" | t }}</p>
      @if (process.truncated) {
        <p class="chat-processes__note">{{ "chat.processesPanel.outputTruncated" | t }}</p>
      }
    </ng-template>
    @if (mobile()) {
      <ng-content />
      <h3>{{ "chat.processesPanel.output" | t }}</h3>
    }
    @if (process.tail || mobile()) {
      <pre>{{ process.tail || ("chat.processesPanel.noOutput" | t) }}</pre>
    } @else {
      <div class="chat-processes__output-empty">
        <app-panel-empty-state
          presentation="desktop"
          [icon]="icons.terminal"
          [heading]="'chat.processesPanel.noOutputTitle' | t"
          description=""
        />
      </div>
    }
    @if (mobile()) {
      <footer class="chat-processes__output-notice">
        <ng-container [ngTemplateOutlet]="notes" />
      </footer>
    } @else {
      <ng-container [ngTemplateOutlet]="notes" />
    }
  `,
  host: { class: "chat-processes__output", tabindex: "0", "(scroll)": "remember()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProcessOutput {
  readonly row = input.required<SessionProcessSummary>({ alias: "appProcessOutput" });
  readonly mobile = input.required<boolean>();
  readonly positions = input.required<Map<string, ScrollPosition>>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly icons = iconData;

  constructor() {
    afterNextRender(() => {
      const position = this.positions().get(this.row().instanceId);
      if (position) {
        this.element.scrollLeft = position.left;
        this.element.scrollTop = position.top;
      }
    });
  }

  remember(): void {
    const { scrollLeft: left, scrollTop: top } = this.element;
    untracked(() => this.positions().set(this.row().instanceId, { left, top }));
  }
}

/** One process with its output, in place of the list. */
@Component({
  selector: "div[appProcessDetail]",
  imports: [
    ElapsedTime,
    IconDirective,
    NgTemplateOutlet,
    PanelLoadingSkeleton,
    ProcessError,
    ProcessOutput,
    ProcessStopButton,
    ScrollPortDirective,
    ScrollStateDirective,
    TranslatePipe,
  ],
  template: `
    @let process = row();
    <ng-template #info>
      @if (process) {
        <div class="chat-processes__output-info">
          @if (mobile()) {
            <strong class="chat-processes__identity" [attr.title]="process.name"
              ><bdi>{{ process.name }}</bdi></strong
            >
          }
          <div class="chat-processes__metadata" [attr.data-status]="process.status">
            <span class="chat-processes__status">{{ status() }}</span>
            <span>
              @if (hasElapsed(process)) {
                <app-elapsed-time [startMs]="process.startedAt" [endMs]="process.endedAt ?? null" />
              }
            </span>
            @if (process.exitCode != null) {
              <span>{{ "chat.processesPanel.exitCode" | t: { code: "" + process.exitCode } }}</span>
            }
            @if (mobile() && process.exitReason) {
              <span>{{ process.exitReason }}</span>
            }
          </div>
          @if (!mobile() && process.exitReason) {
            <p class="chat-processes__note">{{ process.exitReason }}</p>
          }
        </div>
      }
    </ng-template>
    <header
      class="chat-processes__detail-header"
      [class.session-panel-rail]="!mobile()"
      [attr.data-presentation]="mobile() ? null : 'desktop'"
    >
      <span class="chat-processes__rail-control" [class.session-panel-rail__group]="!mobile()">
        <button
          #back
          class="chat-processes__back"
          [class.session-panel-rail__button]="!mobile()"
          type="button"
          [attr.aria-label]="backLabel() | t"
          [attr.title]="mobile() ? null : (backLabel() | t)"
          (click)="leave(back)"
        >
          <svg [appIcon]="icons.chevronLeft"></svg>
          @if (mobile()) {
            {{ backLabel() | t }}
          }
        </button>
      </span>
      @if (!mobile()) {
        <strong class="chat-processes__detail-name" [attr.title]="process?.name"
          ><bdi>{{ process?.name }}</bdi></strong
        >
      }
      @if (process) {
        @if (canStop(process)) {
          <span class="chat-processes__rail-control" [class.session-panel-rail__group]="!mobile()">
            <button
              [appProcessStop]="process"
              [presentation]="presentation()"
              [rail]="!mobile()"
            ></button>
          </span>
        } @else if (!mobile() && process.status === "running") {
          <span class="chat-processes__unavailable">{{
            "chat.processesPanel.cannotStop" | t
          }}</span>
        }
      }
    </header>
    @if (error(); as error) {
      <div [appProcessError]="error" (retry)="retry.emit()"></div>
    }
    @if (process) {
      @if (!mobile()) {
        <ng-container [ngTemplateOutlet]="info" />
      }
      <div
        appScrollState
        [appProcessOutput]="process"
        [appScrollPort]="onScrollPortRef()"
        [mobile]="mobile()"
        [positions]="positions()"
        [attr.aria-label]="'chat.processesPanel.output' | t"
      >
        <ng-container [ngTemplateOutlet]="info" />
      </div>
    } @else if (loading() && !hasResult()) {
      <app-panel-loading-skeleton variant="terminal" [label]="'common.loading' | t" compact />
    } @else {
      <div class="chat-processes__empty" role="status">{{ missing() | t }}</div>
    }
  `,
  host: { class: "chat-processes__detail" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessDetail {
  /** Undefined when the list does not have it, or not yet. */
  readonly row = input.required<SessionProcessSummary | undefined>({ alias: "appProcessDetail" });
  readonly mobile = input.required<boolean>();
  readonly fromDetails = input.required<boolean>();
  readonly stopping = input.required<boolean>();
  readonly loading = input.required<boolean>();
  readonly hasResult = input.required<boolean>();
  /** The list was cut, so the process may still exist. */
  readonly truncated = input.required<boolean>();
  readonly error = input.required<string | null>();
  readonly presentation = input.required<ProcessesPresentation>();
  readonly positions = input.required<Map<string, ScrollPosition>>();
  readonly onScrollPortRef = input<ScrollPort>();
  readonly retry = output();
  readonly back = output<HTMLButtonElement>();

  private readonly backButton = viewChild.required<ElementRef<HTMLButtonElement>>("back");
  private readonly output = viewChild(ProcessOutput);
  protected readonly icons = iconData;
  protected readonly canStop = canStopProcess;
  protected readonly hasElapsed = hasElapsed;
  protected readonly status = computed(() => {
    const row = this.row();
    return row ? processStatus(row, this.stopping()) : "";
  });
  protected readonly backLabel = computed(() =>
    this.fromDetails() ? "chat.processesPanel.backToDetails" : "chat.processesPanel.back",
  );
  protected readonly missing = computed(() =>
    !this.hasResult()
      ? "chat.processesPanel.disconnected"
      : this.truncated()
        ? "chat.processesPanel.omitted"
        : "chat.processesPanel.expired",
  );

  constructor() {
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => (destroyed = true));
    afterNextRender(() => {
      if (!destroyed) {
        this.backButton().nativeElement.focus({ preventScroll: true });
      }
    });
  }

  protected leave(source: HTMLButtonElement): void {
    this.output()?.remember();
    this.back.emit(source);
  }
}
