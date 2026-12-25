import {
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  type OnInit,
} from "@angular/core";
import type { TranscriptFrame, TranscriptRowModel } from "./transcript-frame";
import { TranscriptRowContext, TranscriptRowRemoval } from "./transcript-row-context";

/**
 * Applies the layout of a row to its element and tells the engine about that element. The class
 * and attribute names are the ones by which the ui/src engine finds and measures rows.
 */
@Directive({
  selector: "[transcriptRow]",
  host: {
    class: "chat-virtual-row",
    "[class.chat-virtual-row--first]": "layout().index === 0",
    "[class.chat-virtual-row--compact-activity]": "layout().compactActivity",
    "[style.min-height]": "layout().style.minHeight",
    "[style.height]": "layout().style.height",
    "[style.position]": "layout().style.position",
    "[style.top]": "layout().style.top",
    "[style.bottom]": "layout().style.bottom",
    "[style.margin-top]": "layout().style.marginTop",
    "[style.opacity]": "layout().style.opacity",
    "[style.clip]": "layout().style.clip",
    "[style.content-visibility]": "layout().style.contentVisibility",
    "[attr.data-index]": "layout().index",
    "[attr.data-row-size]": "layout().streaming ? null : layout().size",
    "[attr.data-virtual-row-key]": "row().key",
    "[attr.data-prepared-row]": "layout().active ? null : 'true'",
    "[attr.data-preparing-row]": "layout().preparing ? 'true' : null",
    "[attr.data-streaming-row]": "layout().streaming ? 'true' : null",
    "[attr.inert]": "layout().active ? null : ''",
    "[attr.aria-hidden]": "layout().active ? null : 'true'",
  },
  providers: [
    { provide: TranscriptRowContext, useExisting: TranscriptRowDirective },
    { provide: TranscriptRowRemoval, useExisting: TranscriptRowDirective },
  ],
})
export class TranscriptRowDirective
  extends TranscriptRowContext
  implements OnInit, TranscriptRowRemoval
{
  readonly row = input.required<TranscriptRowModel>({ alias: "transcriptRow" });
  readonly frame = input.required<TranscriptFrame>({ alias: "transcriptFrame" });

  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #destroyRef = inject(DestroyRef);

  readonly key = computed(() => this.row().key);
  readonly presented = computed(() => this.row().presented());
  protected readonly layout = computed(() => this.row().layout());

  // A row keeps its model and its element, so both are registered once.
  ngOnInit(): void {
    const { elementRef } = this.row();
    elementRef(this.#element);
    this.#destroyRef.onDestroy(() => elementRef(undefined));
  }

  messageElementRef(messageKey: string) {
    return this.frame().messageElements.forKey(messageKey);
  }

  onDisconnect(release: () => void) {
    return this.frame().onDisconnect(release);
  }

  onRemove(release: () => void) {
    return this.frame().onRemove(this.key(), release);
  }
}
