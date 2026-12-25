import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import type { SkillLibraryModel } from "./library-state";

/**
 * The frame of the editor and of the import: a form, whose buttons go into `[data-dialog-footer]`.
 * What is in `[data-dialog-feedback]` stays in view above them while the fields scroll.
 * It closes through the library, which asks about unsaved changes first.
 */
@Component({
  selector: "app-skill-library-dialog",
  imports: [DialogHeader, ModalDialog],
  template: `
    <openclaw-modal-dialog
      [label]="heading()"
      [width]="wide() ? '960px' : null"
      (modalCancel)="cancel($event)"
    >
      <form
        #form
        class="oc-dialog skill-library-dialog"
        (submit)="submit($event)"
        (compositionend)="recordCompositionEnd($event)"
        (focusout)="clearCompositionEnd($event)"
        (keyup)="clearCompositionEnd($event)"
        (keydown)="keydown($event)"
      >
        <openclaw-dialog-header
          [title]="heading()"
          [closeDisabled]="busy()"
          (closeRequest)="library().close()"
        />
        <div class="oc-dialog__body"><ng-content /></div>
        <ng-content select="[data-dialog-feedback]" />
        <ng-content select="[data-dialog-footer]" />
      </form>
    </openclaw-modal-dialog>
  `,
  styleUrls: ["../../../shared/config-form/styles/field.css", "./library-dialog.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryDialogFrame {
  readonly library = input.required<SkillLibraryModel>();
  readonly heading = input.required<string>();
  /** For a text with long lines. */
  readonly wide = input(false, { transform: flag });
  /** Ctrl or Cmd with Enter sends the form, unless this says why not. */
  readonly shortcut = input(false, { transform: flag });
  readonly send = output();

  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly busy = computed(() => {
    const library = this.library();
    return library.saving() || library.state.busy;
  });
  private readonly form = viewChild.required<ElementRef<HTMLFormElement>>("form");

  protected cancel(event: Event): void {
    event.preventDefault();
    void this.library().close();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.send.emit();
  }

  protected keydown(event: KeyboardEvent): void {
    if (
      this.shortcut() &&
      event.key === "Enter" &&
      (event.ctrlKey || event.metaKey) &&
      !isComposingKeyboardEvent(event)
    ) {
      event.preventDefault();
      this.form().nativeElement.requestSubmit();
    }
  }
}
