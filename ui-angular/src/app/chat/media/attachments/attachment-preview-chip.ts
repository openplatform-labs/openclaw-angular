import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import type { IconData } from "@ui/components/icon-data-types.ts";
import { IconDirective, type CarbonIcon } from "../../../shared/carbon/icon.directive";
import { ObserveElementDirective } from "./attachment-admission";
import { AttachmentRemove } from "./attachment-remove";

export type ChipRemoval = {
  readonly label: string;
  readonly disabled: boolean;
  onRemove(event: Event): void;
};

/**
 * A small label with an icon for something that belongs to a message: a pasted text, comments, a
 * page. With `removal` it belongs to a draft and has a cross; without it the whole chip is a button.
 *
 *     <app-attachment-preview-chip [icon]="icons.fileText" [label]="excerpt()" (chipClick)="open()" />
 *     <app-attachment-preview-chip [icon]="icons.messageSquare" [removal]="removal()">2 comments</app-attachment-preview-chip>
 *
 * Port of ui/src/pages/chat/components/chat-attachment-preview-chip.tsx.
 */
@Component({
  selector: "app-attachment-preview-chip",
  imports: [AttachmentRemove, IconDirective, NgTemplateOutlet],
  template: `
    @if (removal(); as removal) {
      <button
        #trigger
        type="button"
        class="chat-attachment-file chat-selection-annotations__trigger"
        [disabled]="removal.disabled"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </button>
      <app-attachment-remove
        [label]="removal.label"
        [disabled]="removal.disabled"
        (click)="removal.onRemove($event)"
      />
    } @else {
      <span class="chat-attachment-file"><ng-container [ngTemplateOutlet]="content" /></span>
    }

    <ng-template #content>
      <span class="chat-attachment-preview-icon" aria-hidden="true">
        <svg [appIcon]="icon()"></svg>
      </span>
      <span
        [class]="removal() ? 'chat-selection-annotations__label' : 'chat-attachment-preview-label'"
        dir="auto"
        >{{ label() }}<ng-content
      /></span>
    </ng-template>
  `,
  hostDirectives: [
    { directive: ObserveElementDirective, inputs: ["appObserveElement: elementRef"] },
  ],
  host: {
    class: "chat-attachment-thumb chat-attachment-thumb--file chat-selection-annotations__chip",
    "[attr.role]": 'removal() ? null : "button"',
    "[attr.tabindex]": "removal() ? null : 0",
    "(pointerenter)": "reveal.emit()",
    "(focusin)": "reveal.emit()",
    "(click)": "chipClick.emit()",
    "(keydown)": "keydown($event)",
  },
  styleUrls: ["./styles/attachment-file.css", "./styles/attachment-preview-chip.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentPreviewChip {
  readonly icon = input.required<CarbonIcon | IconData>();
  /** The text. Content of the element follows it. */
  readonly label = input<string>();
  readonly removal = input<ChipRemoval>();
  /** The pointer or the focus came to the chip. */
  readonly reveal = output();
  readonly chipClick = output();

  /** The button inside a chip of a draft. */
  readonly trigger = viewChild<ElementRef<HTMLButtonElement>>("trigger");

  protected keydown(event: KeyboardEvent): void {
    if (!this.removal() && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.click();
      }
    }
  }
}
