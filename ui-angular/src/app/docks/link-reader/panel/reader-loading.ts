import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ReaderExternalAction } from "../content/external-action";

/** The shape of a document until the first answer of the reader. */
@Component({
  selector: "app-reader-loading",
  imports: [ReaderExternalAction, TranslatePipe],
  template: `
    <span class="sr-only" role="status">{{ "linkReader.loadingPreview" | t }}</span>
    <span class="actions"><a [appReaderExternalAction]="target()"></a></span>
    <div class="lr-skeleton" aria-hidden="true">
      <div class="identity">
        <span class="skeleton"></span>
        <span class="skeleton"></span>
      </div>
      <div class="title skeleton"></div>
      <div class="byline">
        <span class="skeleton"></span>
        <span class="skeleton"></span>
      </div>
      <div class="nav">
        <span class="skeleton"></span>
        <span class="skeleton"></span>
        <span class="skeleton"></span>
      </div>
      @for (paragraph of [1, 2]; track paragraph) {
        <div class="paragraph">
          <div class="skeleton"></div>
          <div class="skeleton"></div>
          <div class="skeleton"></div>
        </div>
      }
    </div>
  `,
  host: { class: "lr-loading" },
  styles: `
    :host {
      position: relative;
      display: block;
      max-width: 760px;
      margin-inline: auto;
    }

    /* Where the document has the same link. */
    .actions {
      position: absolute;
      inset-block-start: -3px;
      inset-inline-end: -6px;
    }

    .identity,
    .byline,
    .nav {
      display: flex;
      gap: 10px;
      align-items: center;
    }

    .identity,
    .byline {
      height: 22px;
    }

    .identity > .skeleton {
      width: 132px;
      height: 12px;
    }

    .identity > .skeleton:first-child {
      width: 58px;
      height: 22px;
      border-radius: var(--radius-full);
    }

    .title {
      width: 78%;
      height: 24px;
      margin: 14px 0 16px;
    }

    .byline > .skeleton {
      width: 120px;
      height: 12px;
    }

    .byline > .skeleton:first-child {
      width: 22px;
      height: 22px;
      border-radius: 50%;
    }

    .nav {
      gap: 20px;
      height: 40px;
      margin: 18px 0 24px;
      box-shadow: inset 0 -1px 0 var(--border);
    }

    .nav > .skeleton {
      width: 62px;
      height: 12px;
    }

    .paragraph {
      margin: 0 0 28px;
    }

    .paragraph > .skeleton {
      height: 12px;
      margin: 0 0 12px;
    }

    .paragraph > .skeleton:last-child {
      width: 62%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderLoading {
  readonly target = input.required<LinkReaderTarget>();
}
