import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { lazyComponent, type LazyComponent } from "../../../shared/content-views/lazy-component";
import { LazyElementModal } from "../../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../../shared/ui/lazy-view-error";
import type { SkillLibraryModel } from "./library-state";

type DialogKind = "editor" | "import";

export type LibraryDialogs = Readonly<Record<DialogKind, LazyComponent<unknown>>>;

const DIALOGS: LibraryDialogs = {
  editor: lazyComponent(() => import("./library-editor").then((m) => m.SkillLibraryEditor)),
  import: lazyComponent(() => import("./library-import-dialog").then((m) => m.SkillLibraryImport)),
};

/** The editor of the skill that is open, and the import. Their code loads with the first of each. */
@Component({
  selector: "app-skill-library-dialogs",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @for (dialog of kinds; track dialog) {
      @if (!open().includes(dialog)) {
      } @else if (dialogs()[dialog].component(); as component) {
        <ng-container *ngComponentOutlet="component; inputs: { library: library() }" />
      } @else {
        <openclaw-lazy-element-modal
          [state]="waiting(dialog)"
          (retry)="retry(dialog)"
          (dismiss)="library().close()"
        />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryDialogs {
  readonly library = input.required<SkillLibraryModel>();
  readonly dialogs = input(DIALOGS);

  protected readonly kinds: readonly DialogKind[] = ["editor", "import"];
  private readonly editing = computed(() => this.library().state.draft !== null);
  protected readonly open = computed((): DialogKind[] => [
    ...(this.editing() ? (["editor"] as const) : []),
    ...(this.library().local().importOpen ? (["import"] as const) : []),
  ]);
  private destroyed = false;

  constructor() {
    effect(() => {
      for (const dialog of this.open()) {
        const { component, failure, load } = this.dialogs()[dialog];
        if (!untracked(component) && !untracked(failure)) {
          load();
        }
      }
    });
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected waiting(dialog: DialogKind): LazyElementState {
    const label = t(dialog === "editor" ? "skillLibrary.library" : "skillLibrary.import");
    const element = { label };
    const failure = this.dialogs()[dialog].failure();
    return failure ? { status: "error", element, ...failure } : { status: "loading", element };
  }

  /** After an update of the gateway only a new page has the code. */
  protected retry(dialog: DialogKind): void {
    const { failure, load } = this.dialogs()[dialog];
    if (failure()?.stale) {
      const wanted = () => !this.destroyed && this.open().includes(dialog);
      void retryStaleChunkReloadWhenReachable({ canReload: wanted });
    } else {
      load();
    }
  }
}
