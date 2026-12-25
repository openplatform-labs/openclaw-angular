import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import { type LazyElementState, LazyElementStateView } from "../ui/lazy-view-error";
import { DialogHeader } from "./dialog-header";
import { ModalDialog } from "./modal-dialog";

/**
 * Stands in for a dialog while its code loads, and says why when that failed:
 *
 *     <openclaw-lazy-element-modal [state]="loading()" (retry)="load()" (dismiss)="cancel()" />
 *
 * Without a state it shows nothing. The dialog itself takes its place, so remove the state then.
 */
@Component({
  selector: "openclaw-lazy-element-modal",
  imports: [DialogHeader, LazyElementStateView, ModalDialog],
  template: `
    @if (state(); as state) {
      <openclaw-modal-dialog
        [class.loading]="state.status === 'loading'"
        [label]="state.element.label"
        [width]="state.status === 'loading' ? '360px' : null"
        (modalCancel)="dismiss.emit()"
      >
        @if (state.status === "loading") {
          <div class="oc-dialog">
            <openclaw-dialog-header [title]="state.element.label" (closeRequest)="dismiss.emit()" />
            <div class="oc-dialog__body"><app-lazy-element-state compact [state]="state" /></div>
          </div>
        } @else {
          <app-lazy-element-state
            [state]="state"
            (retry)="retry.emit()"
            (dismiss)="dismiss.emit()"
          />
        }
      </openclaw-modal-dialog>
    }
  `,
  styles: `
    /* The dialog that follows brings its own backdrop, so this one stays light. */
    .loading {
      --openclaw-modal-backdrop-filter: none;
      --openclaw-modal-backdrop-color: var(--overlay-palette-backdrop);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazyElementModal {
  readonly state = input.required<LazyElementState | undefined>();
  readonly retry = output();
  /** Close, Escape or a click beside the dialog. */
  readonly dismiss = output();

  private readonly dialog = viewChild(ModalDialog);
  private readonly status = computed(() => this.state()?.status);

  constructor() {
    // "Retry" leaves with the error, and takes the focus along.
    afterRenderEffect(() => {
      const dialog = this.dialog();
      if (this.status() && dialog) {
        untracked(() => dialog.focusContent());
      }
    });
  }
}
