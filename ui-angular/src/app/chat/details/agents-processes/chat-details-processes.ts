import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { SessionProcessSummary } from "@openclaw/gateway-protocol/schema/session-processes";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerProcessesEnglish } from "@ui/i18n/locales/en-processes.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { ProcessesPanelData } from "@ui/pages/chat/processes-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import { ReportDesktopDetailsContent } from "../shell/chat-details-content-presence";
import {
  ChatDetailsDesktopSection,
  DetailsSectionContent,
} from "../shell/chat-details-desktop-section";
import { writeDetailsSnapshot } from "../shell/details-snapshot";
import { RestoreProcessDetailsFocus } from "./chat-details-process-return";
import {
  createProcessesPresentation,
  type ProcessesPresentation,
  runningProcesses,
} from "./chat-processes-presentation";
import { createKeyedListMotion } from "./keyed-list-motion";
import { useDetailsProcessesStyles } from "./process-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);
registerEnglishCatalog(registerProcessesEnglish);

type RowData = Pick<SessionProcessSummary, "processId" | "instanceId" | "name" | "canStop">;

@Component({
  selector: "app-chat-details-desktop-process-row",
  imports: [IconDirective, RestoreProcessDetailsFocus, ScrollStateDirective, TranslatePipe],
  template: `
    <button
      class="chat-details-processes__open"
      type="button"
      [appRestoreProcessFocus]="row().instanceId"
      [restoreFocusPresented]="presented()"
      [attr.aria-label]="row().name + '. ' + status()"
      [disabled]="!presented()"
      (click)="open.emit()"
    >
      <span class="chat-details-processes__icon" aria-hidden="true">
        <svg [appIcon]="icons.squareTerminal"></svg>
        <span class="chat-details-processes__badge" data-status="running">
          <span class="chat-details-processes__spinner"></span>
        </span>
      </span>
      <span class="chat-details-processes__name" appScrollState="horizontal">{{ row().name }}</span>
    </button>
    @if (row().canStop) {
      <button
        class="chat-details-processes__action chat-details-processes__stop"
        type="button"
        [attr.aria-label]="'chat.processesPanel.stop' | t: { name: row().name }"
        [disabled]="!presented() || stop().stopping()"
        (click)="requestStop()"
      >
        @if (stop().stopping()) {
          <span class="chat-details-processes__spinner"></span>
        } @else {
          <svg [appIcon]="icons.stop"></svg>
        }
      </button>
    }
    @if (stop().stopping()) {
      <span class="sr-only" role="status">{{ status() }}</span>
    }
  `,
  host: {
    class: "chat-details-processes__row",
    role: "listitem",
    "data-status": "running",
    "[attr.data-process-id]": "row().processId",
    "[attr.data-stopping]": "stop().stopping() ? '' : null",
    "[attr.data-actionable]": "row().canStop ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DesktopProcessRow {
  readonly row = input.required<RowData>();
  readonly presentation = input.required<ProcessesPresentation>();
  readonly presented = input.required<boolean>();
  readonly open = output();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly icons = iconData;
  protected readonly stop = computed(() => this.presentation().createStop(this.row));
  protected readonly status = computed(() =>
    t(
      this.stop().stopping()
        ? "chat.processesPanel.stopping"
        : "chat.processesPanel.status.running",
    ),
  );

  get id(): string {
    return this.row().instanceId;
  }

  protected requestStop(): void {
    if (this.presented()) {
      void this.stop().stop();
    }
  }
}

/** The section of the desktop details with what runs in the background now. */
@Component({
  selector: "app-chat-details-processes",
  imports: [
    Button,
    ChatDetailsDesktopSection,
    DetailsSectionContent,
    DesktopProcessRow,
    NgTemplateOutlet,
    ReportDesktopDetailsContent,
    TranslatePipe,
  ],
  template: `
    <ng-template #problem>
      @if (error(); as error) {
        <div class="chat-details-processes__error" role="alert" appReportDesktopDetailsContent>
          <span>{{ error }}</span>
          <button
            appButton
            kind="tertiary"
            type="button"
            [disabled]="!presented() || presentation.pending()"
            (click)="processes()()?.refresh()"
          >
            {{ "common.retry" | t }}
          </button>
        </div>
      }
    </ng-template>
    <ng-template #content>
      @if (visibleRows().length > 0) {
        <div class="chat-details-processes" [attr.aria-busy]="presentation.pending()">
          <ng-container [ngTemplateOutlet]="problem" />
          <div
            class="chat-details-processes__list"
            role="list"
            [attr.aria-label]="'chat.sessionDetails.processes' | t"
          >
            @for (row of visibleRows(); track row.instanceId) {
              <app-chat-details-desktop-process-row
                [row]="row"
                [presentation]="presentation"
                [presented]="presented()"
                (open)="requestOpen(row.instanceId)"
              />
            }
          </div>
          <button
            class="chat-details-processes__view-all"
            type="button"
            [disabled]="!presented()"
            (click)="requestOpen()"
          >
            @if (hidden() > 0) {
              {{ "chat.sessionDetails.showMore" | t: { count: "" + hidden() } }}
            } @else {
              {{ "chat.processesPanel.viewAll" | t }}
            }
          </button>
        </div>
      } @else {
        <ng-container [ngTemplateOutlet]="problem" />
      }
    </ng-template>
    @if (motion.present()) {
      <div #shell class="chat-details-processes__envelope">
        <div #motionContent class="chat-details-processes__motion-content">
          @if (visibleRows().length > 0) {
            <details
              appChatDetailsDesktopSection
              section="processes"
              [title]="'chat.sessionDetails.processes' | t"
              [expanded]="expanded()"
              [presented]="presented()"
              (expandedChange)="expandedChange.emit($event)"
              (revealMotionChange)="revealing.set($event)"
            >
              <ng-template appDetailsContent
                ><ng-container [ngTemplateOutlet]="content"
              /></ng-template>
            </details>
          }
        </div>
      </div>
    } @else {
      <ng-container [ngTemplateOutlet]="content" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsProcesses {
  /** Reads the data, which changes in place: the signal of its owner. */
  readonly processes = input.required<() => ProcessesPanelData | undefined>();
  readonly presented = input.required<boolean>();
  readonly expanded = input.required<boolean>();
  readonly details = input.required<ChatDetailsProps>();
  readonly expandedChange = output<boolean>();
  /** Undefined opens the list. */
  readonly open = output<string | undefined>();

  private readonly shell = viewChild<ElementRef<HTMLElement>>("shell");
  private readonly motionContent = viewChild<ElementRef<HTMLElement>>("motionContent");
  private readonly rows = viewChildren(DesktopProcessRow);
  protected readonly revealing = signal(false);

  private readonly snapshot = computed(() => pickSnapshot(this.processes()()));
  protected readonly presentation = createProcessesPresentation(() => this.processes()(), true);
  private readonly live = computed(() => runningProcesses(this.snapshot().rows));
  /** The rows of the last visit, until this one knows its own. */
  private readonly cached = computed(() => this.details().cachedDetails?.processes);
  protected readonly visibleRows = computed((): readonly RowData[] =>
    this.snapshot().hasResult || this.snapshot().errorKind === "access"
      ? this.live().slice(0, 3)
      : (this.cached()?.rows ?? []).map(({ processId, instanceId, name }) => ({
          processId,
          instanceId,
          name,
          canStop: false,
        })),
  );
  protected readonly hidden = computed(
    () =>
      (this.snapshot().hasResult ? this.live().length : (this.cached()?.total ?? 0)) -
      this.visibleRows().length,
  );
  protected readonly error = computed(() =>
    this.snapshot().errorKind !== "read" ? this.snapshot().error : null,
  );
  protected readonly motion = createKeyedListMotion({
    ids: () => this.visibleRows().map((row) => row.instanceId),
    rows: this.rows,
    shell: () => this.shell()?.nativeElement,
    content: () => this.motionContent()?.nativeElement,
    scope: this.presentation.scope,
    ready: () => Boolean(this.snapshot().hasResult || this.cached()),
    active: () =>
      this.presented() &&
      this.expanded() &&
      !this.revealing() &&
      this.snapshot().errorKind !== "access",
  });

  constructor() {
    useDetailsProcessesStyles();
    writeDetailsSnapshot(
      () => this.details().onDetailsSnapshot,
      () => {
        const { hasResult, errorKind } = this.snapshot();
        return hasResult || errorKind === "access"
          ? {
              processes: {
                total: this.live().length,
                rows: this.visibleRows().map(({ processId, instanceId, name }) => ({
                  processId,
                  instanceId,
                  name,
                })),
              },
            }
          : undefined;
      },
    );
  }

  protected requestOpen(instanceId?: string): void {
    if (this.presented()) {
      this.open.emit(instanceId);
    }
  }
}

function pickSnapshot(data: ProcessesPanelData | undefined) {
  const { rows = [], hasResult = false, error = null, errorKind = null } = data?.snapshot ?? {};
  return { rows, hasResult, error, errorKind };
}
