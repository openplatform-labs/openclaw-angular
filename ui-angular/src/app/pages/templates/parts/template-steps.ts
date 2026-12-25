import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { TemplateArtwork } from "../../../shared/content-views/template-artwork-view";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";

/**
 * The frame in which a reader walks through a template: its picture and name, or the way back and
 * the name of the step, then the content and the buttons. Every step starts at its top, with the
 * focus on its name.
 *
 *     <app-template-steps [title]="title()" [navigation]="steps()" [backLabel]="…" (back)="…">
 *       <p data-steps-intro>…</p>
 *       <button data-steps-end …></button>
 *       …
 *       <openclaw-modal-actions data-steps-footer>…</openclaw-modal-actions>
 *     </app-template-steps>
 */
@Component({
  selector: "app-template-steps",
  imports: [IconButton, TemplateArtwork],
  template: `
    <header [class.template-steps__header--detail]="!!backLabel()">
      @if (backLabel(); as label) {
        <button
          appIconButton
          class="template-steps__back"
          [icon]="arrow"
          [label]="label"
          (click)="back.emit()"
        ></button>
      } @else {
        <span class="template-steps__art" aria-hidden="true">
          <app-template-artwork [source]="iconUrl()" />
        </span>
      }
      <div class="template-steps__title">
        <ng-content select="[data-steps-status]" />
        <h2 #heading tabindex="-1">{{ title() }}</h2>
        <ng-content select="[data-steps-intro]" />
      </div>
      <ng-content select="[data-steps-end]" />
    </header>
    <div #body class="template-steps__body" tabindex="0"><ng-content /></div>
    <footer><ng-content select="[data-steps-footer]" /></footer>
  `,
  styleUrl: "./template-steps.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "template-package-preview",
    "[class.template-creator--detail]": "!!backLabel()",
    "[attr.role]": "label() ? 'region' : null",
    "[attr.aria-label]": "label() || null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateSteps {
  readonly title = input.required<string>();
  /** Changes with every step. */
  readonly navigation = input.required<number>();
  /** Null on the first step. */
  readonly backLabel = input<string | null>(null);
  readonly iconUrl = input<string>();
  /** Names the frame where it is not the content of a dialog. */
  readonly label = input("");
  readonly back = output();

  protected readonly arrow = iconFor("arrowLeft");
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");
  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");

  constructor() {
    let shown: number | undefined;
    afterRenderEffect(() => {
      const step = this.navigation();
      if (shown !== undefined && shown !== step) {
        this.body().nativeElement.scrollTo?.(0, 0);
        this.heading().nativeElement.focus({ preventScroll: true });
      }
      shown = step;
    });
  }
}
