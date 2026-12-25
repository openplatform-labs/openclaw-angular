import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import type { ControlUiLinkReaderPreview } from "@openclaw-src/shared/control-ui-link-reader.js";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { ItemCardError } from "./item-card-error";
import { ItemCardPreview } from "./item-card-preview";

export type LinkPreview = LinkReaderTarget & ControlUiLinkReaderPreview;

export type ItemCardView =
  | { readonly kind: "loading" }
  | {
      readonly kind: "error";
      readonly target: LinkReaderTarget;
      readonly message: () => string;
    }
  | {
      readonly kind: "preview";
      readonly preview: LinkPreview;
      /** Known from before, not confirmed now. */
      readonly cached: boolean;
      readonly error: (() => string) | undefined;
    };

/** The card of a link that a reader knows, such as a pull request. */
@Component({
  selector: "app-link-item-card",
  imports: [ItemCardError, ItemCardPreview],
  template: `
    @let view = value();
    @switch (view.kind) {
      @case ("loading") {
        <div class="link-reader-hovercard__skeleton" aria-hidden="true">
          @for (row of placeholders; track row.name) {
            <div [class]="'link-reader-hovercard__' + row.name">
              @for (part of row.parts; track part) {
                <span [class]="'skeleton link-reader-hovercard__placeholder--' + part"></span>
              }
            </div>
          }
        </div>
      }
      @case ("error") {
        <app-link-item-card-error [target]="view.target" [message]="view.message()" />
      }
      @case ("preview") {
        <app-link-item-card-preview
          [preview]="view.preview"
          [cached]="view.cached"
          [error]="view.error?.()"
        />
      }
    }
  `,
  styleUrl: "./styles/link-reader-hovercard.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemCard {
  readonly value = input.required<ItemCardView>();

  protected readonly placeholders = [
    { name: "header", parts: ["badge", "subtitle", "time"] },
    { name: "title", parts: ["title"] },
    { name: "footer", parts: ["author", "metadata"] },
  ] as const;
}
