import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import type { RequiredPlacement } from "../places/place-controls";

/** Instead of the pickers when the Gateway decides where sessions run. */
@Component({
  selector: "app-required-session-placement",
  imports: [Button, TranslatePipe],
  template: `
    {{ placement().label }}
    @if (placement().failed && !placement().loading) {
      <button appButton type="button" kind="secondary" (click)="placement().retry()">
        {{ "common.retry" | t }}
      </button>
    }
  `,
  styleUrl: "./styles/trigger.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__select", role: "status", "data-required-placement": "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequiredSessionPlacement {
  readonly placement = input.required<RequiredPlacement>();
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
}
