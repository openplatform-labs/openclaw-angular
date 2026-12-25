import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../../shared/carbon/carbon-element";
import { CdsButton } from "../../shared/carbon/elements/button";
import type { TerminalUploadCard as UploadCard } from "./view-model";

/**
 * The progress of the files that go to the machine of the shell. It lies over the lower corner of
 * the terminal and takes no room, so it goes between the terminal and the input field.
 */
@Component({
  selector: "app-terminal-upload-card",
  imports: [CdsButton, TranslatePipe],
  template: `
    <div
      class="tp-upload-card"
      [class.tp-upload-card--failed]="card().failed"
      [attr.role]="card().failed ? 'alert' : 'status'"
      [attr.aria-live]="card().failed ? 'assertive' : 'polite'"
    >
      <div class="tp-upload-card__header">
        <div class="tp-upload-card__copy">
          <div class="tp-upload-card__title">{{ card().label }}</div>
          <div class="tp-upload-card__file" [title]="card().fileName">{{ card().fileName }}</div>
        </div>
        <div class="tp-upload-card__actions">
          @if (card().canRetry) {
            <cds-button
              class="tp-upload-retry"
              kind="ghost"
              [size]="buttonSize()"
              [disabled]="!connected()"
              (click)="retry.emit()"
              >{{ "terminal.retryUpload" | t }}</cds-button
            >
          }
          <cds-button
            class="tp-upload-cancel"
            kind="ghost"
            [size]="buttonSize()"
            (click)="cancelUpload.emit()"
            >{{ "common.cancel" | t }}</cds-button
          >
        </div>
      </div>
      <div
        class="tp-upload-progress"
        role="progressbar"
        aria-valuemin="0"
        [attr.aria-label]="card().label"
        [attr.aria-valuemax]="card().total"
        [attr.aria-valuenow]="card().completed"
      >
        <span class="tp-upload-progress__fill" [style.transform]="fill()"></span>
        @if (!card().failed) {
          <span class="tp-upload-progress__activity"></span>
        }
      </div>
      @if (card().error; as error) {
        <div class="tp-upload-card__error">{{ error }}</div>
      }
      @if (card().canInsert) {
        <cds-button
          class="tp-upload-insert"
          kind="tertiary"
          [size]="buttonSize()"
          [disabled]="!connected()"
          (click)="insert.emit()"
          >{{ "terminal.insertUploadedPaths" | t }}</cds-button
        >
      }
    </div>
  `,
  styles: `
    :host {
      position: relative;
      z-index: 5;
      display: block;
      flex: none;
      height: 0;
    }

    .tp-upload-card {
      position: absolute;
      right: 10px;
      bottom: 10px;
      width: min(340px, calc(100% - 20px));
      padding: 10px 12px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: color-mix(in srgb, var(--bg) 94%, var(--text));
      box-shadow: var(--overlay-shadow);
      color: var(--text);
      font-size: var(--control-ui-text-sm);
    }

    .tp-upload-card--failed {
      border-color: color-mix(in srgb, var(--danger) 55%, var(--border));
    }

    .tp-upload-card__header {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: flex-start;
    }

    .tp-upload-card__copy {
      flex: 1 1 150px;
      min-width: 0;
    }

    .tp-upload-card__title {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .tp-upload-card--failed .tp-upload-card__title,
    .tp-upload-card__error {
      color: var(--danger);
    }

    .tp-upload-card__file {
      margin-top: 2px;
      overflow: hidden;
      color: var(--muted);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tp-upload-card__error {
      margin-top: 8px;
      line-height: 1.35;
      overflow-wrap: anywhere;
    }

    .tp-upload-card__actions {
      display: flex;
      flex: none;
      margin-inline: auto -8px;
    }

    .tp-upload-insert {
      margin-top: 10px;
    }

    .tp-upload-progress {
      position: relative;
      height: 3px;
      margin-top: 8px;
      overflow: hidden;
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--border) 72%, transparent);

      &:dir(rtl) {
        transform: scaleX(-1);
      }
    }

    .tp-upload-progress__fill,
    .tp-upload-progress__activity {
      position: absolute;
      inset-block: 0;
      left: 0;
      border-radius: inherit;
      background: var(--accent);
    }

    .tp-upload-progress__fill {
      width: 100%;
      transition: transform 180ms ease-out;
    }

    .tp-upload-progress__activity {
      width: 26%;
      opacity: 0.7;
      animation: terminal-upload-activity 1.15s ease-in-out infinite;
    }

    .tp-upload-card--failed .tp-upload-progress__fill {
      background: var(--danger);
    }

    :host(.is-mobile) .tp-upload-card {
      right: 14px;
      bottom: 14px;
      left: 14px;
      width: auto;
      padding: 12px;
      border-radius: var(--radius-lg);
    }

    @keyframes terminal-upload-activity {
      from {
        transform: translateX(-110%);
      }

      to {
        transform: translateX(385%);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .tp-upload-progress__fill {
        transition: none;
      }

      .tp-upload-progress__activity {
        animation: none;
      }
    }

    @media (forced-colors: active) {
      .tp-upload-progress {
        outline: 1px solid CanvasText;
      }

      .tp-upload-progress__fill,
      .tp-upload-card--failed .tp-upload-progress__fill,
      .tp-upload-progress__activity {
        background: Highlight;
      }
    }
  `,
  host: { "[class.is-mobile]": "mobile()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalUploadCard {
  readonly card = input.required<UploadCard>();
  readonly connected = input(true, { transform: flag });
  readonly mobile = input(false, { transform: flag });

  readonly retry = output();
  readonly cancelUpload = output();
  /** Types the paths of the files that arrived into the terminal. */
  readonly insert = output();

  protected readonly buttonSize = computed(() => (this.mobile() ? "lg" : "sm"));
  protected readonly fill = computed(() => {
    const { completed, total } = this.card();
    return `translateX(${(completed / total - 1) * 100}%)`;
  });
}
