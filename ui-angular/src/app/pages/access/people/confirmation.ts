import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";

/**
 * What a change does to other people, before it happens:
 *
 *     <app-access-confirmation action="Remove Mia" (cancelled)="…" (confirmed)="…">
 *       <p>Their devices disconnect now.</p>
 *     </app-access-confirmation>
 *
 * It takes the focus, on the harmless button. Names can be long, so its buttons wrap their text.
 */
@Component({
  selector: "app-access-confirmation",
  imports: [Button, TranslatePipe],
  template: `
    <div role="note"><ng-content /></div>
    <div class="ocid-access__actions">
      <button
        #cancel
        appButton
        type="button"
        kind="secondary"
        [disabled]="disabled()"
        (click)="cancelled.emit()"
      >
        {{ "accessPage.cancel" | t }}
      </button>
      <button
        appButton
        type="button"
        [kind]="harmless() ? 'primary' : 'danger'"
        [disabled]="disabled()"
        (click)="confirmed.emit()"
      >
        {{ action() }}
      </button>
    </div>
  `,
  styleUrl: "../styles/confirmation.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-access__confirmation" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Confirmation {
  /** Names what is done and to whom. */
  readonly action = input.required<string>();
  readonly disabled = input(false, { transform: flag });
  /** For a change that takes nothing away. */
  readonly harmless = input(false, { transform: flag });
  readonly cancelled = output();
  readonly confirmed = output();

  private readonly cancel = viewChild.required("cancel", {
    read: ElementRef<HTMLButtonElement>,
  });

  constructor() {
    afterNextRender(() => this.cancel().nativeElement.focus());
  }
}
