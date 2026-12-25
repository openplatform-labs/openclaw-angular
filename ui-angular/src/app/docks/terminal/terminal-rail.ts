import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import chevronLeft from "@carbon/icons/es/chevron--left/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { useSessionPanelRailStyles } from "../../chat/side-panel/files/side-file-styles";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import type { TerminalPanelView } from "./terminal-panel";
import { TerminalRef } from "./terminal-ref.directive";
import type { TerminalRailView } from "./view-model";

/** The bar above an embedded terminal, with the way back to the list of sessions. */
@Component({
  selector: "app-terminal-rail",
  imports: [Button, IconDirective, TerminalRef, TranslatePipe],
  template: `
    @let state = view();
    @let shown = rail();
    @if (state.mobile) {
      <button
        appButton
        type="button"
        kind="ghost"
        class="tp-rail__action"
        [icon]="icons.sessions"
        [terminalRef]="state.picker.hostedTriggerRef"
        [attr.aria-label]="'terminal.sessions' | t"
        (click)="state.picker.onToggle()"
      >
        {{ "terminal.sessionsLabel" | t }}
      </button>
      @if (shown.upload) {
        <button
          appButton
          type="button"
          kind="ghost"
          class="tp-rail__action tp-upload"
          [icon]="icons.attach"
          [attr.aria-label]="'terminal.addFiles' | t"
          [disabled]="shown.uploadDisabled"
          (click)="state.upload.chooseFiles()"
        >
          {{ "terminal.addFilesLabel" | t }}
        </button>
      }
    } @else {
      <div class="session-panel-rail__group">
        <button
          type="button"
          class="session-panel-rail__button"
          [terminalRef]="state.picker.hostedTriggerRef"
          [title]="'terminal.sessions' | t"
          [attr.aria-label]="'terminal.sessions' | t"
          (click)="state.picker.onToggle()"
        >
          <svg [appIcon]="icons.back"></svg>
        </button>
      </div>
      <div class="tp-rail__identity">
        <strong [title]="shown.name">{{ shown.name }}</strong>
        <span [title]="shown.cwd ?? ''">{{ shown.cwd }}</span>
      </div>
      @if (shown.dockBottom) {
        <div class="session-panel-rail__group">
          <button
            type="button"
            class="session-panel-rail__button"
            [disabled]="shown.dockDisabled"
            [title]="'terminal.dockBottom' | t"
            [attr.aria-label]="'terminal.dockBottom' | t"
            (click)="state.onDock('bottom')"
          >
            <svg [appIcon]="icons.dockBottom"></svg>
          </button>
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      align-items: center;
      min-width: 0;
    }

    :host(:not(.session-panel-rail)) {
      gap: 8px;
      justify-content: space-between;
      min-height: 42px;
      padding: 0 4px;
      border-bottom: 1px solid var(--border);
      background: color-mix(in srgb, var(--bg) 55%, var(--bg-elevated));
    }

    .tp-rail__identity {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;

      /* A long path fades out at its end instead of being cut. */
      > * {
        overflow: hidden;
        mask-image: linear-gradient(to right, black calc(100% - 16px), transparent);
        white-space: nowrap;

        &:dir(rtl) {
          mask-image: linear-gradient(to left, black calc(100% - 16px), transparent);
        }
      }

      > strong {
        color: var(--text);
        font-size: calc(13px * var(--control-ui-text-scale, 1));
        font-weight: 500;
        line-height: calc(18px * var(--control-ui-text-scale, 1));
      }

      > span {
        color: var(--muted);
        font-size: calc(11px * var(--control-ui-text-scale, 1));
        line-height: calc(14px * var(--control-ui-text-scale, 1));
      }
    }
  `,
  host: {
    class: "tp-rail",
    "[class.session-panel-rail]": "!mobile()",
    "[attr.data-presentation]": "mobile() ? null : 'desktop'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalRail {
  readonly view = input.required<TerminalPanelView>();
  readonly rail = input.required<TerminalRailView>();

  protected readonly mobile = computed(() => this.view().mobile);
  protected readonly icons = {
    attach: iconFor("paperclip"),
    back: chevronLeft,
    dockBottom: iconFor("sessionPanelDockBottom"),
    sessions: iconFor("server"),
  };

  constructor() {
    useSessionPanelRailStyles();
  }
}
