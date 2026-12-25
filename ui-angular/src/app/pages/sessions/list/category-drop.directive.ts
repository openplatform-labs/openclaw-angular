import { Directive, inject, input, signal } from "@angular/core";
import { SESSION_DRAG_MIME } from "@ui/lib/sessions/drag.ts";
import { SessionsPageStore } from "../state";

const carriesSession = (event: DragEvent) =>
  event.dataTransfer?.types.includes(SESSION_DRAG_MIME) === true;

/** Takes a dragged session into a group. Null takes it out of its group, undefined takes none. */
@Directive({
  selector: "[appCategoryDrop]",
  host: {
    "[class.session-drop-target--active]": "over()",
    "(dragover)": "dragOver($event)",
    "(dragleave)": "over.set(false)",
    "(drop)": "drop($event)",
  },
})
export class CategoryDrop {
  readonly category = input.required<string | null | undefined>({ alias: "appCategoryDrop" });

  private readonly store = inject(SessionsPageStore);
  protected readonly over = signal(false);

  protected dragOver(event: DragEvent): void {
    if (this.accepts(event)) {
      event.preventDefault();
      // A row lies in the section of its group. Only one of them takes the session.
      event.stopPropagation();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "move";
      }
      this.over.set(true);
    }
  }

  protected drop(event: DragEvent): void {
    const category = this.category();
    if (category === undefined || !this.accepts(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.over.set(false);
    const key = event.dataTransfer?.getData(SESSION_DRAG_MIME);
    if (key) {
      void this.store.assignCategory(key, category);
    }
  }

  private accepts(event: DragEvent): boolean {
    return (
      this.category() !== undefined &&
      this.store.groupBy() === "category" &&
      !this.store.groupWriteDisabledReason() &&
      carriesSession(event)
    );
  }
}
