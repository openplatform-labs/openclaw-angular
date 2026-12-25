import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { iconFor } from "../../../shared/ui/icons";
import type { ProviderRail } from "./provider-rail";

/** The dragged tab itself follows the pointer, so the browser draws nothing. */
const EMPTY_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/**
 * The providers beside the list of models, in an order that the person can change by dragging or
 * with Alt and an arrow key.
 *
 * Port of ui/src/pages/chat/components/chat-model-provider-rail.tsx.
 */
@Component({
  selector: "app-chat-model-provider-rail",
  imports: [IconDirective, ProviderIcon, TranslatePipe],
  template: `
    <div
      class="chat-controls__provider-rail"
      role="tablist"
      [attr.aria-label]="'chat.selectors.model' | t"
      [attr.aria-orientation]="rail().orientation()"
      [attr.data-dragging]="dragging() ? '' : null"
      [style.--rail-drag-x]="(rail().dragOffset()?.x ?? 0) + 'px'"
      [style.--rail-drag-y]="(rail().dragOffset()?.y ?? 0) + 'px'"
      (dragover)="rail().dragMove($event)"
    >
      @for (tab of rail().tabs(); track tab.id) {
        <div
          class="chat-controls__provider-slot"
          (dragover)="rail().dragOver(tab.id, $event)"
          (drop)="rail().drop(tab.id, $event)"
        >
          <button
            type="button"
            role="tab"
            class="chat-controls__provider-tab"
            [attr.data-tab-value]="tab.id"
            [attr.data-chat-model-provider-toggle]="tab.id"
            [attr.data-dragging]="tab.dragging ? '' : null"
            [attr.aria-label]="tab.label"
            [attr.aria-selected]="tab.selected"
            [attr.draggable]="tab.draggable"
            [tabindex]="tab.tabIndex"
            [disabled]="disabled()"
            [style.--rail-shift]="tab.shift + 'px'"
            (dragstart)="dragStart(tab.id, $event)"
            (dragend)="rail().dragEnd()"
            (click)="$event.stopPropagation(); rail().select(tab.id)"
            (keydown)="keydown(tab.id, $event)"
          >
            @switch (tab.kind) {
              @case ("favorites") {
                <svg class="chat-controls__provider-icon" [appIcon]="star"></svg>
              }
              @case ("provider") {
                <app-provider-icon
                  class="chat-controls__provider-icon"
                  [provider]="tab.id"
                  [presentation]="tab.presentation"
                  [size]="16"
                />
              }
              @default {
                <span
                  class="chat-controls__provider-icon chat-controls__provider-icon--target"
                  aria-hidden="true"
                  >›</span
                >
              }
            }
          </button>
        </div>
      }
    </div>
    <span class="sr-only" aria-live="polite">{{ rail().announcement() }}</span>
  `,
  styleUrls: ["./styles/provider-rail.css", "./styles/provider-heading.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelProviderRail {
  readonly rail = input.required<ProviderRail>();
  readonly disabled = input(false);

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly star = iconFor("star");
  protected readonly dragging = computed(() =>
    this.rail()
      .tabs()
      .some((tab) => tab.dragging),
  );
  private readonly active = computed(
    () =>
      this.rail()
        .tabs()
        .find((tab) => tab.selected)?.id,
  );
  private readonly dragImage = new Image();

  constructor() {
    this.dragImage.src = EMPTY_IMAGE;
    afterRenderEffect(() => {
      const active = this.active();
      if (active !== undefined) {
        this.tab(active)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
    });
  }

  protected dragStart(id: string, event: DragEvent): void {
    this.rail().dragStart(id, event);
    if (!event.defaultPrevented && this.dragImage.naturalWidth) {
      event.dataTransfer?.setDragImage(this.dragImage, 0, 0);
    }
  }

  protected keydown(id: string, event: KeyboardEvent): void {
    const rtl = getComputedStyle(this.host).direction === "rtl";
    const next = this.rail().keydown(id, event, rtl);
    if (next === undefined) {
      return;
    }
    const focus = () => this.tab(next)?.focus({ preventScroll: true });
    focus();
    // A tab that moved is another place in the document, which costs it the focus.
    afterNextRender(focus, { injector: this.injector });
  }

  private tab(id: string): HTMLElement | undefined {
    return [...this.host.querySelectorAll<HTMLElement>("[data-tab-value]")].find(
      (tab) => tab.dataset["tabValue"] === id,
    );
  }
}
