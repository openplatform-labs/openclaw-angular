import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from "@angular/core";
import type { SessionProcessSummary } from "@openclaw/gateway-protocol/schema/session-processes";
import { iconData } from "@ui/components/icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import type { ProcessesPresentation } from "./chat-processes-presentation";

export const processStatus = (row: SessionProcessSummary, stopping: boolean) =>
  t(stopping ? "chat.processesPanel.stopping" : `chat.processesPanel.status.${row.status}`);

export const canStopProcess = (row: SessionProcessSummary) =>
  row.status === "running" && row.canStop;

export const hasElapsed = (row: SessionProcessSummary) =>
  row.status === "running" || row.endedAt !== undefined;

/**
 * Takes the focus from the panel, which held it while the control that had it was gone. The panel
 * is the value; without one nothing happens.
 */
@Directive({ selector: "[appTakePanelFocus]" })
export class TakePanelFocus {
  readonly panel = input.required<HTMLElement | null>({ alias: "appTakePanelFocus" });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      const panel = this.panel();
      if (panel && panel.ownerDocument.activeElement === panel) {
        element.focus({ preventScroll: true });
      }
    });
  }
}

@Component({
  selector: "button[appProcessStop]",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (rail()) {
      <span class="chat-processes__stop-mark" aria-hidden="true"></span>
    } @else {
      <svg [appIcon]="icons.square"></svg>
    }
    {{ (stop().stopping() ? "chat.processesPanel.stopping" : "chat.runControls.stop") | t }}
  `,
  host: {
    type: "button",
    class: "chat-processes__stop",
    "[class.session-panel-rail__button]": "rail()",
    "[class.session-panel-rail__button--labelled]": "rail()",
    "[attr.aria-label]": "label()",
    "[disabled]": "stop().stopping()",
    "(click)": "stop().stop()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessStopButton {
  readonly row = input.required<SessionProcessSummary>({ alias: "appProcessStop" });
  readonly presentation = input.required<ProcessesPresentation>();
  /** In the bar above the output of a process on a computer. */
  readonly rail = input(false, { transform: flag });

  protected readonly icons = iconData;
  protected readonly stop = computed(() => this.presentation().createStop(this.row));
  protected readonly label = computed(() =>
    t("chat.processesPanel.stop", { name: this.row().name }),
  );
}

/** An error of the list above its rows, with a retry. */
@Component({
  selector: "div[appProcessError]",
  imports: [Button, TakePanelFocus, TranslatePipe],
  template: `
    {{ message() }}
    <button
      appButton
      kind="tertiary"
      type="button"
      [appTakePanelFocus]="focusFrom()"
      (click)="retryFrom($event)"
    >
      {{ "common.retry" | t }}
    </button>
  `,
  host: { class: "chat-processes__error", role: "alert" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessError {
  readonly message = input.required<string>({ alias: "appProcessError" });
  readonly focusFrom = input<HTMLElement | null>(null);
  readonly retry = output<HTMLButtonElement>();

  protected retryFrom({ currentTarget }: Event): void {
    if (currentTarget instanceof HTMLButtonElement) {
      this.retry.emit(currentTarget);
    }
  }
}

/** One process in the panel. */
@Component({
  selector: "div[appProcessItem]",
  imports: [
    ElapsedTime,
    IconDirective,
    NgTemplateOutlet,
    ProcessStopButton,
    ScrollStateDirective,
    TranslatePipe,
  ],
  template: `
    @let process = row();
    @let running = process.status === "running";
    <ng-template #elapsed>
      @if (hasElapsed(process)) {
        <app-elapsed-time [startMs]="process.startedAt" [endMs]="process.endedAt ?? null" />
      }
    </ng-template>
    <ng-template #name>
      <span class="chat-processes__name" appScrollState="horizontal">{{ process.name }}</span>
    </ng-template>
    @if (mobile()) {
      <div class="chat-processes__mobile-row">
        <span class="chat-processes__terminal" role="img" [attr.aria-label]="status()">
          <svg [appIcon]="icons.terminal"></svg>
          @if (running) {
            <span class="chat-processes__spinner"></span>
          }
          @if (process.status === "completed") {
            <svg class="chat-processes__check" [appIcon]="icons.check"></svg>
          }
        </span>
        <button
          #opener
          class="chat-processes__open"
          type="button"
          [attr.aria-label]="process.name"
          (click)="open.emit()"
        >
          <ng-container [ngTemplateOutlet]="name" />
          <span class="chat-processes__metadata">
            <span [class.chat-processes__failure]="process.status === 'failed'">
              {{ status() }}
              @if (process.exitCode != null) {
                · {{ "chat.processesPanel.exitCode" | t: { code: "" + process.exitCode } }}
              }
            </span>
            <span><ng-container [ngTemplateOutlet]="elapsed" /></span>
          </span>
        </button>
        @if (canStop(process)) {
          <button [appProcessStop]="process" [presentation]="presentation()"></button>
        }
        <span class="chat-processes__chevron" aria-hidden="true">
          <svg [appIcon]="icons.chevronRight"></svg>
        </span>
      </div>
    } @else {
      <div class="chat-processes__desktop-row">
        <span class="chat-processes__terminal" aria-hidden="true">
          <svg [appIcon]="icons.terminal"></svg>
          @if (running) {
            <span class="chat-processes__spinner"></span>
          }
        </span>
        <button
          #opener
          class="chat-processes__open"
          type="button"
          [attr.title]="process.name"
          [attr.aria-label]="process.name"
          (click)="open.emit()"
        >
          <ng-container [ngTemplateOutlet]="name" />
          @if (running) {
            <span class="chat-processes__activity">
              <span [class.text-shimmer]="!stopping()">{{
                stopping() ? status() : ("chat.processesPanel.runningFor" | t)
              }}</span>
              {{ " " }}
              <ng-container [ngTemplateOutlet]="elapsed" />
            </span>
          }
        </button>
        @if (!running) {
          <span class="chat-processes__finished-meta">
            @if (process.status !== "completed") {
              <span [class.chat-processes__failure]="process.status === 'failed'">{{
                status()
              }}</span>
            }
            <ng-container [ngTemplateOutlet]="elapsed" />
          </span>
        }
        @if (canStop(process)) {
          <button [appProcessStop]="process" [presentation]="presentation()"></button>
        } @else if (running) {
          <span class="chat-processes__unavailable">{{
            "chat.processesPanel.cannotStop" | t
          }}</span>
        }
        <span class="chat-processes__chevron" aria-hidden="true">
          <svg [appIcon]="icons.chevronRight"></svg>
        </span>
      </div>
    }
  `,
  host: {
    class: "chat-processes__item",
    role: "listitem",
    "[attr.data-process-id]": "row().processId",
    "[attr.data-status]": "row().status",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessItem {
  readonly row = input.required<SessionProcessSummary>({ alias: "appProcessItem" });
  readonly mobile = input.required<boolean>();
  readonly stopping = input.required<boolean>();
  readonly presentation = input.required<ProcessesPresentation>();
  readonly open = output();

  protected readonly icons = iconData;
  protected readonly canStop = canStopProcess;
  protected readonly hasElapsed = hasElapsed;
  protected readonly status = computed(() => processStatus(this.row(), this.stopping()));
  readonly opener = viewChild.required<ElementRef<HTMLButtonElement>>("opener");
}
