import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";

/** Makes a saved recovery kit useless, after a second click. */
@Component({
  selector: "app-access-clear-kit",
  imports: [Button, TranslatePipe],
  template: `
    @if (confirming()) {
      <button #cancel appButton type="button" kind="secondary" (click)="confirm(false)">
        {{ "accessPage.cancel" | t }}
      </button>
      <button appButton type="button" kind="danger" [disabled]="disabled()" (click)="clear.emit()">
        {{ "accessPage.kitClearConfirm" | t }}
      </button>
    } @else {
      <button
        #trigger
        appButton
        type="button"
        kind="tertiary"
        [disabled]="disabled()"
        (click)="confirm(true)"
      >
        {{ "accessPage.kitClear" | t }}
      </button>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClearKit {
  /** The question closes when this changes. */
  readonly reviewKey = input.required<string>();
  readonly disabled = input(false, { transform: flag });
  readonly clear = output();

  private readonly injector = inject(Injector);
  private readonly cancel = viewChild("cancel", { read: ElementRef<HTMLButtonElement> });
  private readonly trigger = viewChild("trigger", { read: ElementRef<HTMLButtonElement> });
  protected readonly confirming = linkedSignal({
    source: this.reviewKey,
    computation: () => false,
  });

  protected confirm(open: boolean): void {
    this.confirming.set(open);
    afterNextRender(() => (this.cancel() ?? this.trigger())?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
