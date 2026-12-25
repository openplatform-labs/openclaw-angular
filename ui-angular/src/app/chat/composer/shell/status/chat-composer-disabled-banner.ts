import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { BannerNotice } from "../../../../pages/chat/view";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Button } from "../../../../shared/ui/button";
import { iconFor, type IconName } from "../../../../shared/ui/icons";
import { ChatAbortAction } from "../actions/send-button";

registerEnglishCatalog(registerSessionNavigationEnglish);

const ICONS = {
  archive: "archive",
  eye: "eye",
  warning: "alertTriangle",
} satisfies Record<NonNullable<BannerNotice["icon"]>, IconName>;

/**
 * Why the user cannot write here, with what to do about it: in place of the composer, above it, or
 * over the conversation. `visibleBanner` and `bannerNotice` of the view model make the notice.
 *
 *     <app-chat-composer-disabled-banner [banner]="notice" [stop]="stopRun()" />
 *
 * Port of ui/src/pages/chat/components/chat-composer-disabled-banner.tsx.
 */
@Component({
  selector: "app-chat-composer-disabled-banner",
  imports: [Button, ChatAbortAction, IconDirective, TranslatePipe],
  template: `
    @let shown = banner();
    <div
      class="agent-chat__disabled-banner callout callout--action"
      role="status"
      [class.agent-chat__disabled-banner--replacement]="replacement()"
      [class.agent-chat__disabled-banner--compact]="shown.compact"
      [class.agent-chat__disabled-banner--neutral]="shown.neutral"
      [class.info]="!shown.neutral"
    >
      @if (icon(); as icon) {
        <span
          class="agent-chat__disabled-banner-icon"
          aria-hidden="true"
          [class]="'agent-chat__disabled-banner-icon--' + shown.icon"
        >
          <svg [appIcon]="icon"></svg>
        </span>
      }
      <div class="callout__content">
        @if (shown.title) {
          <div class="agent-chat__disabled-banner-title">{{ shown.title }}</div>
        }
        <div class="agent-chat__disabled-banner-detail">{{ shown.text }}</div>
      </div>
      @if (shown.action; as action) {
        <button
          appButton
          type="button"
          class="agent-chat__disabled-banner-action"
          [kind]="action.primary ? 'primary' : 'tertiary'"
          [busy]="action.busy"
          [disabled]="action.disabled && !action.busy"
          [attr.aria-disabled]="action.pending ? 'true' : null"
          [attr.data-authority-pending]="action.pending ? '' : null"
          [attr.title]="action.title"
          (click)="action.run()"
        >
          {{ action.label }}
        </button>
      }
      @if (shown.stop; as stop) {
        <button
          type="button"
          class="agent-chat__disabled-banner-stop"
          [attr.aria-label]="'chat.runControls.stopGenerating' | t"
          (click)="stop.onAbort()"
        >
          <svg [appIcon]="square"></svg>
          <span>{{ "chat.runControls.stop" | t }}</span>
        </button>
      }
      @if (replacement() && !shown.compact && abortable()) {
        <app-chat-abort-action [stop]="stop()" />
      }
    </div>
  `,
  styleUrl: "./styles/disabled-banner.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerDisabledBanner {
  readonly banner = input.required<BannerNotice>();
  /** In place of the composer: a run goes on, which can be stopped from here. */
  readonly abortable = input(false);
  readonly stop = input<(() => void) | undefined>();

  protected readonly square = iconFor("stop");
  protected readonly replacement = computed(() => this.banner().kind === "composer-replacement");
  protected readonly icon = computed(() => {
    const { icon } = this.banner();
    return icon && iconFor(ICONS[icon]);
  });
}

/** In place of the composer when the folder of the session was removed. */
@Component({
  selector: "app-workspace-removed-banner",
  imports: [TranslatePipe],
  template: `
    <div
      class="agent-chat__workspace-removed agent-chat__disabled-banner agent-chat__disabled-banner--replacement callout"
      role="status"
    >
      <div class="callout__content">{{ "chat.composer.workspaceUnavailableDetail" | t }}</div>
    </div>
  `,
  styleUrl: "./styles/disabled-banner.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceRemovedBanner {}
