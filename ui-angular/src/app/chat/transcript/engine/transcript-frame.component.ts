import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  InjectionToken,
  Injector,
  viewChild,
} from "@angular/core";
import type { TranscriptFrame } from "./transcript-frame";
import { TRANSCRIPT_HEADER_CONTENT, TRANSCRIPT_ROW_CONTENT } from "./transcript-row-context";
import { TranscriptRowDirective } from "./transcript-row.directive";

export const TRANSCRIPT_FRAME = new InjectionToken<TranscriptFrame>("transcript frame");

/**
 * The geometry of the transcript: the space of the header, the rows in the flow, and the kept
 * rows out of it. The content of the header and the rows comes from `provideTranscriptViews()`.
 */
@Component({
  selector: "app-transcript-frame",
  imports: [NgComponentOutlet, TranscriptRowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="transition-property: none" [style.height.px]="frame.headerHeight()">
      @if (frame.header(); as view) {
        <ng-container [ngComponentOutlet]="headerContent()" [ngComponentOutletInputs]="{ view }" />
      }
    </div>
    <div class="chat-virtual-sizer" #column>
      <div class="chat-virtual-block" [style.top.px]="frame.blockTop()">
        @for (row of frame.rows(); track row.key) {
          @if (row.layout().active && row.layout().gap > 0) {
            <div aria-hidden="true" [style.height.px]="row.layout().gap"></div>
          }
          <div [transcriptRow]="row" [transcriptFrame]="frame">
            @if (row.view(); as view) {
              <ng-container
                [ngComponentOutlet]="rowContent()"
                [ngComponentOutletInputs]="{ view }"
              />
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class TranscriptFrameComponent {
  protected readonly frame = inject(TRANSCRIPT_FRAME);
  readonly #injector = inject(Injector);
  // Read when the first row or header is rendered, so that an empty transcript needs no views.
  protected readonly rowContent = () => this.#injector.get(TRANSCRIPT_ROW_CONTENT);
  protected readonly headerContent = () => this.#injector.get(TRANSCRIPT_HEADER_CONTENT);
  private readonly column = viewChild.required<ElementRef<HTMLDivElement>>("column");

  constructor() {
    afterNextRender({ earlyRead: () => this.frame.columnRef(this.column().nativeElement) });
    inject(DestroyRef).onDestroy(() => this.frame.columnRef(undefined));
  }
}
