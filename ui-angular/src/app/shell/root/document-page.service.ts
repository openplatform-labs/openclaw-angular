import { inject, Injectable } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  NavigationEnd,
  NavigationError,
  Router,
  type NavigationBehaviorOptions,
} from "@angular/router";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { LazyPart } from "../outlet/lazy-part";

/**
 * Follows the page of a document without a shell, which the router opens while the application
 * starts. App creates it, because that navigation can fail before the document is on screen.
 */
@Injectable({ providedIn: "root" })
export class DocumentPageService {
  readonly #router = inject(Router);
  readonly #opened = Promise.withResolvers<void>();
  #failed: { readonly url: string; readonly extras: NavigationBehaviorOptions } | undefined;

  readonly part = new LazyPart<void>({ load: () => this.#open(), reloadsWhenStale: true });

  constructor() {
    const { documentMode, focusLocation } = inject(APPLICATION_RUNTIME);
    if (!documentMode && !focusLocation) {
      return;
    }
    this.#router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.#opened.resolve();
      } else if (event instanceof NavigationError) {
        this.#failed = { url: event.url, extras: { replaceUrl: true } };
        this.#opened.reject(event.error);
      }
    });
    this.part.open();
  }

  async #open(): Promise<void> {
    if (this.#failed) {
      await this.#router.navigateByUrl(this.#failed.url, this.#failed.extras);
    } else {
      await this.#opened.promise;
    }
  }
}
