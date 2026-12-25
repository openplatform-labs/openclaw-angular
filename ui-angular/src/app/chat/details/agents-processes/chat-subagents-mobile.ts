import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  type TemplateRef,
  viewChild,
  viewChildren,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { SubagentsPanelRow } from "@ui/pages/chat/subagents-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import {
  SubagentDesktopAvatar,
  SubagentListName,
  SubagentModel,
} from "../../tools/cards/subagent-badge";
import { type ChatSubagentMobileStop, MobileStop } from "./chat-subagent-mobile-header";
import type { SubagentStopControl } from "./chat-subagents-presentation";
import { hasSubagentElapsed, SubagentElapsed } from "./subagent-elapsed";
import { useSubagentsMobileStyles } from "./subagent-styles";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type ChatSubagentMobileItem = {
  key: string;
  title: string;
  modelLabel?: string;
  modelCompactLabel?: string;
  modelProvider?: string;
  status: "running" | "waiting" | "queued" | "finished" | "failed" | "stopped";
  statusLabel: string;
  /** Whose working time the row shows. */
  session?: SubagentsPanelRow["session"];
  stop?: ChatSubagentMobileStop;
};

type CreateStop = (key: () => string) => SubagentStopControl;

const STATUS_ICONS = {
  waiting: iconData.clock,
  queued: iconData.clock,
  finished: iconData.check,
  failed: iconData.alertTriangle,
  stopped: iconData.stop,
} as const;

@Component({
  selector: "div[appSubagentMobileRow]",
  imports: [
    IconDirective,
    MobileStop,
    SubagentDesktopAvatar,
    SubagentElapsed,
    SubagentListName,
    SubagentModel,
    TranslatePipe,
  ],
  template: `
    @let row = item();
    <button #opener class="chat-subagents-mobile__open" type="button" (click)="open.emit(row.key)">
      <span
        class="chat-subagents-mobile__indicator"
        [attr.data-status]="row.status"
        role="img"
        [attr.aria-label]="row.statusLabel"
      >
        <app-subagent-desktop-avatar [sessionKey]="row.key" [working]="row.status === 'running'" />
        @if (statusIcon(); as icon) {
          <svg class="chat-subagents-mobile__status" [appIcon]="icon"></svg>
        }
      </span>
      <span class="chat-subagents-mobile__copy">
        <strong><app-subagent-list-name [name]="row.title" /></strong>
        @if ((!finished() && timed()) || row.modelLabel) {
          <span class="chat-subagents-mobile__stats">
            @if (!finished() && timed(); as session) {
              <span>
                @if (row.status === "running" && !row.modelLabel) {
                  {{ "chat.subagentsPanel.workingFor" | t }}
                }
                <app-subagent-elapsed [session]="session" [includeSeconds]="true" />
              </span>
            }
            @if (row.modelLabel; as label) {
              @if (!finished() && timed()) {
                <span aria-hidden="true">·</span>
              }
              <app-subagent-model
                [label]="label"
                [compactLabel]="row.modelCompactLabel"
                [provider]="row.modelProvider"
              />
            }
          </span>
        }
      </span>
    </button>
    @if (finished()) {
      <span class="chat-subagents-mobile__elapsed">
        @if (timed(); as session) {
          <app-subagent-elapsed [session]="session" [includeSeconds]="true" />
        }
      </span>
    }
    @if (row.stop; as stop) {
      @if (!stop.disabled) {
        <app-subagent-mobile-stop [action]="stop" [control]="control()" />
      }
    }
    <svg class="chat-subagents-mobile__chevron" [appIcon]="icons.chevronRight"></svg>
  `,
  host: {
    class: "chat-subagents-mobile__row",
    role: "listitem",
    "[class.chat-subagents-mobile__row--finished]": "finished()",
    "[attr.data-session-key]": "item().key",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MobileRow {
  readonly item = input.required<ChatSubagentMobileItem>({ alias: "appSubagentMobileRow" });
  readonly createStop = input.required<CreateStop>();
  readonly open = output<string>();

  readonly opener = viewChild.required<ElementRef<HTMLButtonElement>>("opener");
  protected readonly icons = iconData;
  protected readonly control = computed(() => this.createStop()(() => this.item().key));
  protected readonly finished = computed(() =>
    ["finished", "failed", "stopped"].includes(this.item().status),
  );
  protected readonly statusIcon = computed(() => {
    const { status } = this.item();
    return status === "running" ? undefined : STATUS_ICONS[status];
  });
  /** The session, when it is known how long it worked. */
  protected readonly timed = computed(() => {
    const { session } = this.item();
    return session && hasSubagentElapsed(session) ? session : undefined;
  });
}

/** The subagents of a session on a phone: those that work, and below them the finished ones. */
@Component({
  selector: "div[appChatSubagentsMobileList]",
  exportAs: "appChatSubagentsMobileList",
  imports: [IconDirective, MobileRow, NgTemplateOutlet],
  template: `
    <ng-container [ngTemplateOutlet]="notice() ?? null" />
    @if (running().length + finished().length > 0 || hasMore()) {
      <section class="chat-subagents-mobile__group">
        <h3 class="chat-subagents-mobile__heading">
          <span>{{ runningLabel() }}</span>
          <span>{{ formatCount()(running().length) }}</span>
        </h3>
        @if (running().length > 0) {
          <div class="chat-subagents-mobile__list" role="list" [attr.aria-label]="runningLabel()">
            @for (item of running(); track item.key) {
              <div
                [appSubagentMobileRow]="item"
                [createStop]="createStop()"
                (open)="open.emit($event)"
              ></div>
            }
          </div>
        } @else {
          <p class="chat-subagents-mobile__empty">{{ noRunningLabel() }}</p>
        }
        <ng-container [ngTemplateOutlet]="runningMore() ?? null" />
      </section>
      <section class="chat-subagents-mobile__group">
        <button
          #toggle
          class="chat-subagents-mobile__disclosure"
          type="button"
          [attr.aria-expanded]="finishedOpen()"
          [attr.aria-controls]="finishedId()"
          (click)="toggleFinished.emit()"
        >
          <span class="chat-subagents-mobile__heading">
            <span>{{ finishedLabel() }}</span>
            <span>{{ formatCount()(finished().length) }}</span>
          </span>
          <svg [appIcon]="finishedOpen() ? icons.chevronDown : icons.chevronRight"></svg>
        </button>
        <div
          class="chat-subagents-mobile__list"
          [id]="finishedId()"
          role="list"
          [attr.aria-label]="finishedLabel()"
          [hidden]="!finishedOpen()"
        >
          @if (finishedOpen()) {
            @for (item of finished(); track item.key) {
              <div
                [appSubagentMobileRow]="item"
                [createStop]="createStop()"
                (open)="open.emit($event)"
              ></div>
            }
          }
        </div>
        <ng-container [ngTemplateOutlet]="finishedMore() ?? null" />
      </section>
    } @else {
      <ng-container [ngTemplateOutlet]="empty() ?? null" />
    }
  `,
  host: {
    class: "chat-subagents-mobile",
    tabindex: "-1",
    "[style.padding]": "emptyLoading() ? '0' : null",
    "[attr.aria-busy]": "loading()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentsMobileList {
  readonly running = input.required<readonly ChatSubagentMobileItem[]>();
  readonly finished = input.required<readonly ChatSubagentMobileItem[]>();
  readonly runningLabel = input.required<string>();
  readonly finishedLabel = input.required<string>();
  readonly noRunningLabel = input.required<string>();
  readonly finishedId = input.required<string>();
  readonly finishedOpen = input.required<boolean>();
  readonly hasMore = input.required<boolean>();
  readonly formatCount = input.required<(count: number) => string>();
  readonly runningMore = input<TemplateRef<unknown>>();
  readonly finishedMore = input<TemplateRef<unknown>>();
  readonly notice = input<TemplateRef<unknown>>();
  readonly empty = input<TemplateRef<unknown>>();
  readonly loading = input.required<boolean>();
  readonly emptyLoading = input(false, { transform: flag });
  readonly createStop = input.required<CreateStop>();
  readonly toggleFinished = output();
  readonly open = output<string>();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly rows = viewChildren(MobileRow);
  private readonly toggle = viewChild<ElementRef<HTMLButtonElement>>("toggle");
  protected readonly icons = iconData;

  constructor() {
    useSubagentsMobileStyles();
  }

  /** Where the focus goes when nothing better is left. */
  firstButton(): HTMLButtonElement | undefined {
    const first = this.running()[0];
    return first
      ? this.rows()
          .find((row) => row.item().key === first.key)
          ?.opener().nativeElement
      : this.toggle()?.nativeElement;
  }
}
