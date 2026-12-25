import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PaneSubagentStop } from "../../header/menu/header-parts";
import { SubagentDesktopAvatar } from "../../tools/cards/subagent-badge";
import {
  ChatSubagentMobileHeader,
  type ChatSubagentMobileStop,
  SubagentReaderTitle,
} from "./chat-subagent-mobile-header";
import { useSubagentsDesktopStyles } from "./subagent-styles";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * In place of the header of a chat pane that is the reader of a subagent (`subagentReader`): goes
 * back to the list, names the subagent and stops it. The details of the session are its content:
 *
 *     <app-subagent-reader-header [sessionKey] [title] [stop] [desktop] [mobile] (back)="…">
 *       <openclaw-chat-details … />
 *     </app-subagent-reader-header>
 *
 * `desktop` and `mobile` are the two presentations of a chat pane; without them it is the header of
 * a narrow column.
 */
@Component({
  selector: "app-subagent-reader-header",
  imports: [
    ChatSubagentMobileHeader,
    IconDirective,
    NgTemplateOutlet,
    PaneSubagentStop,
    SubagentDesktopAvatar,
    SubagentReaderTitle,
    TranslatePipe,
  ],
  template: `
    <ng-template #details><ng-content /></ng-template>
    @if (mobile()) {
      <app-chat-subagent-mobile-header
        [sessionKey]="sessionKey()"
        [title]="title()"
        [backLabel]="'chat.subagentsPanel.back' | t"
        [stop]="mobileStop()"
        (back)="back.emit()"
      >
        <ng-container [ngTemplateOutlet]="details" />
      </app-chat-subagent-mobile-header>
    } @else if (desktop(); as desktop) {
      <header class="subagents-desktop__child-rail session-panel-rail" data-presentation="desktop">
        <span class="session-panel-rail__group">
          <button
            class="subagents-desktop__back session-panel-rail__button"
            type="button"
            [attr.aria-label]="'chat.subagentsPanel.back' | t"
            (click)="back.emit()"
          >
            <svg [appIcon]="icons.chevronLeft"></svg>
          </button>
        </span>
        <app-subagent-desktop-avatar [sessionKey]="desktop.sessionKey" />
        <strong [appSubagentReaderTitle]="title()"></strong>
        @if (stop(); as stop) {
          <span class="session-panel-rail__group">
            <button
              class="subagents-desktop__stop session-panel-rail__button session-panel-rail__button--labelled"
              type="button"
              [attr.aria-label]="'chat.runControls.stopGenerating' | t"
              (click)="stop.onAbort()"
            >
              <svg [appIcon]="icons.stop"></svg>
              <span>{{ "chat.runControls.stop" | t }}</span>
            </button>
          </span>
        }
        <ng-container [ngTemplateOutlet]="details" />
      </header>
    } @else {
      <header class="chat-subagent-detail__header">
        <button class="chat-subagent-detail__back" type="button" (click)="back.emit()">
          <svg [appIcon]="icons.arrowLeft"></svg>
          {{ "chat.subagentsPanel.back" | t }}
        </button>
        <div class="chat-subagent-detail__heading">
          <strong class="chat-subagent-detail__title">{{ title() }}</strong>
          @if (stop(); as stop) {
            <app-pane-subagent-stop (abort)="stop.onAbort()" />
          }
          <ng-container [ngTemplateOutlet]="details" />
        </div>
      </header>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentReaderHeader {
  readonly sessionKey = input.required<string>();
  readonly title = input.required<string>();
  /** Only while the subagent works. `target` names the run. */
  readonly stop = input<{ target: string; onAbort: () => void | Promise<void> }>();
  readonly desktop = input<{ sessionKey: string }>();
  readonly mobile = input(false, { transform: flag });
  readonly back = output();

  protected readonly icons = iconData;
  protected readonly mobileStop = computed((): ChatSubagentMobileStop | undefined => {
    const stop = this.stop();
    return (
      stop && {
        target: stop.target,
        label: t("chat.runControls.stop"),
        accessibleLabel: t("chat.subagentsPanel.stop", { name: this.title() }),
        disabled: false,
        pending: false,
        confirmation: {
          title: t("chat.subagentsPanel.stopConfirmTitle"),
          message: t("chat.subagentsPanel.stopConfirmMessage"),
          confirmLabel: t("chat.subagentsPanel.stopConfirmAction"),
          cancelLabel: t("common.cancel"),
        },
        onConfirm: stop.onAbort,
      }
    );
  });

  constructor() {
    useSubagentsDesktopStyles();
  }
}
