import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import faceSatisfied from "@carbon/icons/es/face--satisfied/20.js";
import { IconDirective } from "../carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../floating/popover";
import type { OverlayPlacement } from "../floating/overlay-controller";
import { EmojiSearchPanel } from "./emoji-search-panel";
import { PickerLoadError } from "./picker-state";

/**
 * A button that opens an EmojiSearchPanel beside it. The texts come from the caller:
 *
 *     <openclaw-emoji-picker [label]="'agents.identity.chooseEmoji' | t" [value]="emoji()"
 *       [favorites]="favorites" [searchLabel]="…" [gridLabel]="…" [emptyLabel]="…"
 *       (picked)="emoji.set($event)" />
 */
@Component({
  selector: "openclaw-emoji-picker",
  imports: [EmojiSearchPanel, IconDirective, PickerLoadError, Popover, PopoverBody, PopoverTrigger],
  template: `
    <button
      type="button"
      class="trigger"
      [attr.aria-label]="label()"
      [attr.title]="label()"
      [disabled]="disabled()"
      [appPopoverTrigger]="popover"
    >
      @if (showValue() && value(); as emoji) {
        <span aria-hidden="true">{{ emoji }}</span>
      } @else {
        <svg [appIcon]="face"></svg>
      }
    </button>
    <app-popover
      #popover
      transient
      [label]="label()"
      [placement]="placement()"
      [disabled]="disabled()"
      (afterHide)="query.set('')"
    >
      <ng-template appPopoverBody>
        <div class="body">
          @defer (on immediate) {
            <app-emoji-search-panel
              #panel
              [defaults]="favorites()"
              [selected]="selected()"
              [searchLabel]="searchLabel()"
              [gridLabel]="gridLabel()"
              [emptyLabel]="emptyLabel()"
              [(query)]="query"
              (picked)="choose($event)"
            />
          } @error {
            <app-picker-load-error />
          }
        </div>
      </ng-template>
    </app-popover>
  `,
  styles: `
    :host {
      --oc-popover-padding: 12px;

      display: inline-block;
    }

    .trigger {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--muted);
      font-size: 20px;
      line-height: 1;
    }

    .trigger:is(:hover, [aria-expanded="true"]):not(:disabled) {
      background: var(--cds-background-hover);
      color: var(--text);
    }

    .trigger:focus-visible {
      outline-offset: -2px;
    }

    .trigger:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    /* The size of the panel, which is there from the start while its emoji load. */
    .body {
      width: min(282px, calc(100vw - 48px));
      min-height: calc(min(230px, 40vh) + 32px + 8px - 4px);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmojiPicker {
  /** The name of the button and of the popover. */
  readonly label = input.required<string>();
  readonly value = input<string | null>();
  /** Shows the chosen emoji in the button instead of the symbol. */
  readonly showValue = input(false, { transform: booleanAttribute });
  readonly favorites = input.required<readonly string[]>();
  readonly searchLabel = input.required<string>();
  readonly gridLabel = input.required<string>();
  readonly emptyLabel = input.required<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly placement = input<OverlayPlacement>("bottom-end");
  readonly picked = output<string>();

  protected readonly face = faceSatisfied;
  protected readonly query = signal("");
  protected readonly selected = computed(() => {
    const value = this.value();
    return value ? [value] : [];
  });
  private readonly popover = viewChild.required(Popover);
  // By its name and not by its class, which would load the panel at once.
  private readonly panel = viewChild<EmojiSearchPanel>("panel");

  constructor() {
    afterRenderEffect(() => this.panel()?.focus());
  }

  protected choose(emoji: string): void {
    if (!this.disabled()) {
      this.picked.emit(emoji);
      this.popover().close();
    }
  }
}
