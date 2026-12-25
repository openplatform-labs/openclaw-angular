import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Tooltip } from "../../shared/floating/tooltip.directive";
import { iconFor } from "../../shared/ui/icons";
import { ShortcutHint } from "../../shared/ui/kbd";
import type { PaletteProps } from "./palette-props";

/** Starts the session, or says why that is not possible now. */
@Component({
  selector: "app-palette-submit",
  imports: [IconDirective, ShortcutHint, Tooltip, TranslatePipe],
  template: `
    <ng-template #shortcut>
      <app-shortcut-hint [label]="'palette.startSessionBackground' | t" [combo]="combo" />
    </ng-template>
    <span class="target" [appTooltip]="reason() ?? shortcut" [appTooltipOptions]="tooltip">
      <button
        type="button"
        class="chat-send-btn cmd-palette__create"
        [class.busy]="submitting()"
        [attr.aria-label]="'palette.startSessionBackground' | t"
        [attr.aria-busy]="saving() || submitting()"
        [disabled]="palette().composing || !palette().draft.canSubmit"
        (click)="submit.emit()"
      >
        <svg [appIcon]="submitting() ? loader : send"></svg>
      </button>
    </span>
  `,
  styles: `
    :host,
    .target {
      display: inline-flex;
      flex: none;
    }

    button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      padding: 5px;
      border: 0;
      border-radius: var(--radius-full);
      background: var(--chat-send-bg);
      color: var(--chat-send-foreground);
      transition:
        background var(--duration-fast) ease,
        color var(--duration-fast) ease;

      &:hover:not(:disabled) {
        background: var(--chat-send-hover-bg);
      }

      &:active:not(:disabled) {
        background: var(--chat-send-active-bg);
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: 2px;
      }

      &:disabled {
        background: var(--surface-hover);
        color: var(--chat-composer-control-disabled);
        cursor: not-allowed;
      }

      @media (forced-colors: active) {
        border: 1px solid ButtonBorder;
      }
    }

    svg {
      width: 18px;
      height: 18px;
      stroke-width: 2px;
    }

    .busy svg {
      animation: spin 2.25s linear infinite;
    }

    @keyframes spin {
      to {
        rotate: 1turn;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .busy svg {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteSubmit {
  /** A new object after each change. */
  readonly palette = input.required<PaletteProps>();
  readonly saving = input(false);
  readonly submit = output();

  protected readonly send = iconFor("arrowUp");
  protected readonly loader = iconFor("loader");
  protected readonly combo = KEYBOARD_SHORTCUT_COMBOS.modifiedEnter;
  protected readonly tooltip = { placement: "bottom-end" } as const;
  protected readonly submitting = computed(() => this.palette().draft.submitting);
  /** Undefined where the shortcut is said instead. */
  protected readonly reason = computed(() => {
    const { draft } = this.palette();
    return (
      draft.disabledReason ??
      (draft.hasPrompt
        ? isMobileBrowserPlatform()
          ? t("palette.startSessionBackground")
          : undefined
        : t("palette.promptRequired"))
    );
  });
}
