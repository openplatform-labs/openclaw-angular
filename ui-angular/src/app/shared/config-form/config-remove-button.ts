import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  viewChild,
} from "@angular/core";
import trash from "@carbon/icons/es/trash-can/16.js";
import { flag } from "../carbon/carbon-element";
import { IconButton } from "../ui/icon-button";
import type { CollectionFocus } from "./collection-focus";

/** Removes a row of a list and keeps the focus in the list. */
@Component({
  selector: "app-config-remove-button",
  imports: [IconButton],
  template: `
    <button
      #button
      appIconButton
      [icon]="trash"
      [size]="28"
      [label]="label()"
      [disabled]="disabled()"
      (click)="press()"
    ></button>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigRemoveButton<Key> {
  readonly label = input.required<string>();
  readonly disabled = input(false, { transform: flag });
  readonly rowKey = input.required<Key>();
  readonly focusOrder = input.required<CollectionFocus<Key>>();
  /** Returns false when the row has to stay. */
  readonly remove = input.required<() => boolean>();

  protected readonly trash = trash;
  private readonly button = viewChild.required<unknown, ElementRef<HTMLButtonElement>>("button", {
    read: ElementRef,
  });
  /** This component is gone when the row is. */
  private readonly injector = inject(EnvironmentInjector);

  constructor() {
    effect((onCleanup) => {
      onCleanup(this.focusOrder().register(this.rowKey(), this.button().nativeElement));
    });
  }

  protected press(): void {
    const button = this.button().nativeElement;
    const focused = document.activeElement === button;
    const destination = this.focusOrder().destinations(this.rowKey());
    if (!this.remove()() || !focused) return;
    const moveFocus = () => {
      if (document.activeElement === document.body) destination()?.focus();
    };
    if (button.isConnected) afterNextRender(moveFocus, { injector: this.injector });
    else moveFocus();
  }
}
