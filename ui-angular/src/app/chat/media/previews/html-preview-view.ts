import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent, type LazyComponent } from "../../../shared/content-views/lazy-component";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import type { HtmlPreviewSource } from "./html-preview";

registerEnglishCatalog(registerBoardEnglish);

/** The outline of a page, while its preview loads. */
@Component({
  selector: "app-html-preview-loading",
  imports: [PanelLoadingSkeleton, TranslatePipe],
  template: `
    <app-panel-loading-skeleton
      variant="document"
      compact
      [overlay]="overlay()"
      [label]="'common.loading' | t"
    />
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HtmlPreviewLoading {
  /** Lies over the preview that is there already. */
  readonly overlay = input(false, { transform: booleanAttribute });
}

/** Why a page is not shown, with a retry. */
@Component({
  selector: "app-html-preview-error",
  imports: [Button, TranslatePipe],
  template: `
    <div class="chat-html-preview__error" role="alert">
      {{ message() }}
      <button appButton type="button" kind="tertiary" size="sm" (click)="retry.emit()">
        {{ "common.retry" | t }}
      </button>
      @if (unreachable()) {
        <details>
          <summary>{{ "board.widget.moreInfo" | t }}</summary>
          <p>{{ "board.widget.sandboxUnreachableHint" | t }}</p>
        </details>
      }
    </div>
  `,
  styleUrl: "./styles/html-preview.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HtmlPreviewError {
  readonly message = input.required<string>();
  /** The sandbox host did not answer: explains how to make it reachable. */
  readonly unreachable = input(false, { transform: booleanAttribute });
  readonly retry = output();
}

/**
 * Previews an HTML file. Its code loads on demand:
 *
 *     <div class="chat-html-preview">
 *       <app-html-preview [source]="presentation" />
 *     </div>
 *
 * Port of HtmlPreview in ui/src/pages/chat/components/chat-html-preview-view.tsx.
 */
@Component({
  selector: "app-html-preview",
  imports: [ChatImportBoundary, HtmlPreviewLoading],
  template: `
    <app-chat-import-boundary [source]="code()" [inputs]="inputs()" [fallback]="loading" />
    <ng-template #loading><app-html-preview-loading /></ng-template>
  `,
  styleUrl: "./styles/html-preview.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HtmlPreview {
  /** From `createFileHtmlPreview().presentation()` or `createTextPreview()`. */
  readonly source = input.required<HtmlPreviewSource>();

  private readonly file = computed(() => [this.source().sourceIdentity, this.source().html], {
    equal: sameScope,
  });
  /** Another file asks again for code that could not be loaded, and ends the reload for this one. */
  protected readonly code = linkedSignal<unknown, LazyComponent<unknown>>({
    source: this.file,
    computation: (_file, previous) =>
      previous && !untracked(previous.value.failure)
        ? previous.value
        : lazyComponent(() => import("./chat-html-preview").then((it) => it.ChatHtmlPreview)),
  });
  protected readonly inputs = computed(() => {
    const { html, sourceIdentity, title, embedSandboxMode, sessionFileSource, assetBaseUrl } =
      this.source();
    return { html, sourceIdentity, title, embedSandboxMode, sessionFileSource, assetBaseUrl };
  });
}

/** The code of a viewer could not be loaded: the text is shown below the message. */
@Component({
  selector: "app-html-preview-source-fallback",
  imports: [LazyViewError],
  template: `
    <app-lazy-view-error [error]="error()" [stale]="stale()" (retry)="retry.emit()" />
    <pre class="sidebar-attachment-preview__text">{{ text() }}</pre>
  `,
  styleUrl: "./styles/attachment-preview.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HtmlPreviewSourceFallback {
  readonly error = input.required<unknown>();
  readonly stale = input(false, { transform: booleanAttribute });
  readonly text = input.required<string>();
  readonly retry = output();
}
