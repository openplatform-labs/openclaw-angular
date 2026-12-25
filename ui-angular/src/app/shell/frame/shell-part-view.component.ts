import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, type Type } from "@angular/core";
import { LazyElementModal } from "../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../shared/ui/lazy-view-error";
import type { ShellPart } from "./shell-part";

/**
 * A dialog of the shell that loads on request, with a small dialog in its place until its code is
 * there and when that fails. Port of ShellRequestedComponent in ui/src for parts without inputs:
 * the component takes what it needs from the ShellFrame.
 */
@Component({
  selector: "app-shell-part-view",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @let view = part().view();
    @if (view?.status === "ready") {
      <ng-container [ngComponentOutlet]="view.value" />
    } @else {
      <openclaw-lazy-element-modal
        [state]="waiting()"
        (retry)="part().retry()"
        (dismiss)="part().close()"
      />
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellPartView {
  readonly part = input.required<ShellPart<Type<unknown>>>();
  /** The title of the dialog that stands in. */
  readonly label = input.required<string>();

  protected readonly waiting = computed<LazyElementState | undefined>(() => {
    const view = this.part().view();
    const element = { label: this.label() };
    switch (view?.status) {
      case "loading":
        return { status: "loading", element };
      case "error":
        return { status: "error", element, error: view.error, stale: view.stale };
      default:
        return undefined;
    }
  });
}
