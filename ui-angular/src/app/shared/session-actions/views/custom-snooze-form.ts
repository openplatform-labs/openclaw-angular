import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../carbon/elements/button";
import { Popover, PopoverBody } from "../../floating/popover";
import type { CustomSnooze } from "../menu/custom-snooze";

registerEnglishCatalog(registerSessionMenuEnglish);

const ROW = '[data-value="snooze-custom"]';
let instances = 0;

/** The form for a date and time, beside the row "Choose a time" of the menu around it. */
@Component({
  selector: "app-custom-snooze-form",
  imports: [CdsButton, Popover, PopoverBody, TranslatePipe],
  template: `
    <app-popover
      #popover
      transient
      placement="bottom-start"
      panelClass="session-menu__snooze-picker"
      [label]="'sessionsView.snoozeChooseTime' | t"
      (afterHide)="picker().close()"
    >
      <ng-template appPopoverBody>
        <form
          novalidate
          (click)="$event.stopPropagation()"
          (keydown)="$event.stopPropagation()"
          (submit)="submit($event)"
        >
          <span tabindex="0" (focus)="(picker().disabled() ? cancel : save).focus()"></span>
          <label class="session-menu__snooze-field">
            <span>{{ "sessionsView.snoozeDateTime" | t }}</span>
            <input
              #field
              type="datetime-local"
              required
              autofocus
              step="60"
              [min]="picker().min()"
              [value]="picker().value()"
              [attr.aria-invalid]="picker().error() !== undefined"
              [attr.aria-describedby]="helpId"
              (input)="picker().setValue(field.value)"
            />
          </label>
          <p [id]="helpId">{{ picker().zone() }}</p>
          <p class="session-menu__snooze-error" role="alert">{{ picker().error() }}</p>
          <div class="session-menu__snooze-buttons">
            <cds-button #cancel kind="secondary" size="sm" (click)="picker().close()">
              {{ "common.cancel" | t }}
            </cds-button>
            <cds-button
              #save
              size="sm"
              [disabled]="picker().disabled()"
              (click)="submit($event)"
            >
              {{ "sessionsView.snooze" | t }}
            </cds-button>
          </div>
          <span tabindex="0" (focus)="field.focus()"></span>
        </form>
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./custom-snooze-form.css",
  // The popover draws its panel itself.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomSnoozeForm {
  readonly picker = input.required<CustomSnooze>();

  protected readonly helpId = `session-custom-snooze-help-${(instances += 1)}`;
  private readonly popover = viewChild.required(Popover);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect(() => {
      const open = this.picker().open();
      const popover = this.popover();
      untracked(() => {
        if (!open) {
          if (popover.isOpen()) {
            popover.close(popover.overlay.containsFocus() ? "return" : "none");
          }
          return;
        }
        const row = this.host.closest(".oc-menu")?.querySelector<HTMLElement>(ROW);
        if (!popover.isOpen() && (!row || !popover.openFrom(row))) {
          this.picker().close();
        }
      });
    });
  }

  /** Called for Enter and for the button: Carbon's does not submit a form. */
  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.picker().submit()) {
      this.popover().overlay.surface.querySelector("input")?.focus();
    }
  }
}
