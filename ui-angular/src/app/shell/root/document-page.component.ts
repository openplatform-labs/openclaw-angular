import { ChangeDetectionStrategy, Component, computed, effect, inject } from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { LoadingState } from "../../shared/ui/loading-state";
import { DocumentPageService } from "./document-page.service";
import { FocusDocumentService } from "./focus-document.service";

/** The page of an approval, a question or a focus address, and its place until it is there. */
@Component({
  selector: "app-document-page",
  imports: [LazyViewError, LoadingState, RouterOutlet, TranslatePipe],
  template: `
    @if (failure(); as failure) {
      <app-lazy-view-error
        closable
        [actionLabel]="'common.retry' | t"
        [busy]="failure.retrying"
        [error]="failure.error"
        [stale]="failure.stale"
        (retry)="part.retry()"
        (dismiss)="document.close()"
      />
    } @else if (part.state().status === "loading") {
      <app-loading-state />
    }
    <router-outlet />
  `,
  styles: `
    :host {
      display: contents;
    }

    app-lazy-view-error {
      min-height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentPage {
  protected readonly part = inject(DocumentPageService).part;
  protected readonly document = inject(FocusDocumentService);
  protected readonly failure = computed(() => {
    const state = this.part.state();
    return state.status === "error" ? state : null;
  });

  constructor() {
    effect(() => {
      if (this.failure()) {
        finishBootFrame();
      }
    });
  }
}
