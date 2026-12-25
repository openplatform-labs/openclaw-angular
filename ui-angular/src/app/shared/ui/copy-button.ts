import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import close from "@carbon/icons/es/close/16.js";
import copy from "@carbon/icons/es/copy/16.js";
import { handleCopyButton } from "@ui/components/copy-button-state.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";

/**
 * Copies `text`, shows and announces the result, then returns to the idle label. Another `text`
 * replaces the button, so that the result of an older copy cannot appear on the new one.
 */
@Component({
  selector: "app-copy-button",
  imports: [IconDirective],
  template: `
    @for (source of [{ text: text() }]; track source.text) {
      <button
        type="button"
        [class.bare]="bare()"
        [disabled]="disabled()"
        [attr.aria-label]="idleLabel()"
        [attr.title]="title()"
        (click)="copy($event, source.text, feedback)"
      >
        <span class="icon" aria-hidden="true">
          <svg class="idle" [appIcon]="copyIcon"></svg>
          <svg class="copied" [appIcon]="checkmark"></svg>
          <svg class="failed" [appIcon]="close"></svg>
        </span>
      </button>
      <span #feedback class="sr-only" role="status" hidden></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
    }

    button {
      display: inline-grid;
      place-items: center;
      width: 28px;
      height: 24px;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-full);
      background: var(--bg-elevated);
      color: var(--muted);
      transition: background var(--duration-fast) var(--ease-out);

      &.bare {
        width: 24px;
        border-color: transparent;
        background: transparent;
      }

      &:hover:where(:not(:disabled)) {
        background: var(--cds-background-hover);
        color: var(--cds-icon-primary);
      }

      &:active:where(:not(:disabled)) {
        background: var(--cds-background-active);
      }

      &:disabled {
        color: var(--cds-icon-disabled);
        cursor: default;
      }

      &[data-copy-state="copied"] {
        border-color: var(--ok-subtle);
        background: var(--ok-subtle);
        color: var(--ok);
      }

      &[data-copy-state="error"] {
        border-color: var(--danger-subtle);
        background: var(--danger-subtle);
        color: var(--danger);
      }
    }

    .icon {
      display: grid;

      > svg {
        grid-area: 1 / 1;
        width: var(--chrome-icon-size);
        height: var(--chrome-icon-size);
        transition: opacity 150ms ease;
      }
    }

    .copied,
    .failed,
    [data-copy-state="copied"] .idle,
    [data-copy-state="error"] .idle {
      opacity: 0;
    }

    [data-copy-state="copied"] .copied,
    [data-copy-state="error"] .failed {
      opacity: 1;
    }

    @media (prefers-reduced-motion: reduce) {
      button,
      .icon > svg {
        transition: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyButton {
  private readonly i18n = inject(I18nService);

  readonly text = input.required<string>();
  /** The name of the button at rest. Say what is copied when a page has several of them. */
  readonly label = input<string>();
  /** Without border and background, for a row of icon buttons. */
  readonly bare = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });

  protected readonly copyIcon = copy;
  protected readonly checkmark = checkmark;
  protected readonly close = close;
  protected readonly idleLabel = computed(
    () => this.label() ?? this.i18n.t("chat.actions.copyAsMarkdown"),
  );
  private readonly result = linkedSignal<string, string | undefined>({
    source: this.text,
    computation: () => undefined,
  });
  protected readonly title = computed(() => this.result() ?? this.idleLabel());

  protected copy(event: Event, text: string, feedback: HTMLElement): void {
    void handleCopyButton(event, text, this.idleLabel(), {
      feedback,
      onFeedback: (label) => this.result.set(label),
    });
  }
}
