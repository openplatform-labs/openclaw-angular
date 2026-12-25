import {
  ChangeDetectionStrategy,
  Component,
  input,
  type OnInit,
  output,
  signal,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";

/** Takes the text that is selected on the page, outside of the panel, into the conversation. */
@Component({
  selector: "app-plugin-selection-button",
  imports: [IconButton, TranslatePipe],
  template: `
    <button
      appIconButton
      class="rail-header__action"
      [size]="28"
      [icon]="icon"
      [label]="'assistantPanel.attachSelection' | t"
      [tooltip]="'assistantPanel.attachSelectionTooltip' | t"
      [disabled]="!available()"
      (mousedown)="attachSelection($event)"
      (click)="attachByKeyboard($event)"
    ></button>
  `,
  styles: ":host { display: contents; }",
  host: { "(document:selectionchange)": "update()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSelectionButton implements OnInit {
  /** What is selected in here belongs to the conversation already. */
  readonly within = input.required<HTMLElement>();
  readonly attach = output<string>();

  protected readonly icon = iconFor("messageSquare");
  protected readonly available = signal(false);

  ngOnInit(): void {
    this.update();
  }

  protected update(): void {
    this.available.set(this.externalSelection() !== null);
  }

  /** On mousedown, since the click comes after the browser has dropped the selection. */
  protected attachSelection(event: Event): void {
    event.preventDefault();
    const selection = this.externalSelection();
    if (selection) {
      this.attach.emit(selection.toString());
    }
  }

  protected attachByKeyboard(event: MouseEvent): void {
    if (event.detail === 0) {
      this.attachSelection(event);
    }
  }

  private externalSelection(): Selection | null {
    const selection = window.getSelection();
    return selection && !selection.isCollapsed && !this.within().contains(selection.anchorNode)
      ? selection
      : null;
  }
}
