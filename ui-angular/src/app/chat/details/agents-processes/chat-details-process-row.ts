import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import type { SessionProcessSummary } from "@openclaw/gateway-protocol/schema/session-processes";
import { iconData } from "@ui/components/icon-data.ts";
import { registerProcessesEnglish } from "@ui/i18n/locales/en-processes.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ElapsedTime } from "../../../shared/ui/elapsed-time";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { NgTemplateOutlet } from "@angular/common";
import { RestoreProcessDetailsFocus } from "./chat-details-process-return";
import type { ProcessesPresentation } from "./chat-processes-presentation";
import { useDetailsProcessesStyles } from "./process-styles";

registerEnglishCatalog(registerProcessesEnglish);

/** One process in the details on a phone and in the list of what runs in the background. */
@Component({
  selector: "app-chat-details-process-row",
  imports: [
    ElapsedTime,
    IconDirective,
    NgTemplateOutlet,
    RestoreProcessDetailsFocus,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    <ng-template #content>
      <span class="chat-details-processes__icon" aria-hidden="true">
        <svg [appIcon]="icons.squareTerminal"></svg>
        <span class="chat-details-processes__badge" [attr.data-status]="row().status">
          <span class="chat-details-processes__spinner"></span>
        </span>
      </span>
      <span appTextOverflow class="chat-details__process-name" [attr.title]="row().name">{{
        row().name
      }}</span>
      <span class="chat-details__process-elapsed" aria-hidden="true">
        <app-elapsed-time [startMs]="row().startedAt" [endMs]="row().endedAt ?? null" />
      </span>
    </ng-template>
    @if (openable()) {
      <button
        type="button"
        class="chat-details__process"
        [appRestoreProcessFocus]="row().instanceId"
        [restoreFocusPresented]="!disabled()"
        [attr.title]="title()"
        [attr.aria-label]="description()"
        [disabled]="disabled()"
        (click)="open.emit(row().instanceId)"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </button>
    } @else {
      <div class="chat-details__process" [attr.title]="title()">
        <ng-container [ngTemplateOutlet]="content" />
      </div>
    }
    @if (row().canStop) {
      <button
        class="chat-details-processes__action chat-details-processes__stop"
        type="button"
        [attr.aria-label]="'chat.processesPanel.stop' | t: { name: row().name }"
        [disabled]="disabled() || stop().stopping()"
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
      <span class="sr-only" role="status">{{ "chat.processesPanel.stopping" | t }}</span>
    }
  `,
  host: {
    class: "chat-details-processes__row",
    role: "listitem",
    "[attr.data-process-id]": "row().processId",
    "[attr.data-status]": "row().status",
    "[attr.data-stopping]": "stop().stopping() ? '' : null",
    "[attr.data-actionable]": "row().canStop ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsProcessRow {
  readonly row = input.required<SessionProcessSummary>();
  readonly presentation = input.required<ProcessesPresentation>();
  /** Without it the row shows the process but is no button. */
  readonly openable = input(false, { transform: flag });
  /** The tooltip of the row says name and state. */
  readonly hoverDescription = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly open = output<string>();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly icons = iconData;
  protected readonly stop = computed(() => this.presentation().createStop(this.row));
  protected readonly description = computed(() =>
    [this.row().name, t(`chat.processesPanel.status.${this.row().status}`)]
      .filter(Boolean)
      .join(". "),
  );
  protected readonly title = computed(() => (this.hoverDescription() ? this.description() : null));

  /** For the list that moves its rows. */
  get id(): string {
    return this.row().instanceId;
  }

  constructor() {
    useDetailsProcessesStyles();
  }

  protected requestStop(): void {
    if (!this.disabled()) {
      void this.stop().stop();
    }
  }
}
