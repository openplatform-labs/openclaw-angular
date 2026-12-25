import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconButton } from "../../../shared/ui/icon-button";

/**
 * The round cross at the corner of a file in a draft. The label names the file. Listen to `(click)`.
 *
 *     <app-attachment-remove [label]="removeLabel" [disabled]="locked()" (click)="remove()" />
 */
@Component({
  selector: "app-attachment-remove",
  imports: [IconButton],
  template: `
    <button
      #button
      appIconButton
      class="chat-attachment-remove"
      [icon]="icons.x"
      [label]="label()"
      [tooltip]="false"
      [disabled]="disabled()"
      (click)="pressed($event)"
    ></button>
  `,
  host: { "[style.display]": '"contents"' },
  styleUrl: "./styles/attachment-remove.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentRemove {
  readonly label = input.required<string>();
  readonly disabled = input<boolean>();
  readonly button = viewChild.required("button", { read: ElementRef<HTMLButtonElement> });
  protected readonly icons = iconData;

  /** A click that reaches the icon of a disabled button would go on to the listener of the host. */
  protected pressed(event: Event): void {
    if (this.disabled()) {
      event.stopPropagation();
    }
  }
}
