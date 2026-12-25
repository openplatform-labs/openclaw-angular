import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { ChatQueueItem, QUEUE_DRAG_MIME } from "./chat-queue-item";
import { queueList, type ChatQueueControls } from "./chat-queue-model";
import { QueueDragScroll } from "./queue-drag-scroll";

/**
 * The messages that wait to be sent, with what can be done about each: steer, retry, edit, copy,
 * remove, and change the order by dragging or with the arrow keys. It draws nothing when the queue
 * is empty.
 *
 *     <app-chat-queue [controls]="queueControls()" />
 *
 * Port of ui/src/pages/chat/components/chat-composer-queue.tsx.
 */
@Component({
  selector: "app-chat-queue",
  imports: [ChatQueueItem, IconDirective, TranslatePipe],
  template: `
    @if (list().items.length > 0) {
      <div class="chat-queue" role="status" aria-live="polite">
        @if (list().state; as state) {
          @if (state.tone === "paused") {
            <div class="chat-queue__paused" data-chat-queue-global-state="paused">
              <span class="chat-queue__leading"><svg [appIcon]="icons.pause"></svg></span>
              <span class="chat-queue__paused-copy">
                <span class="chat-queue__paused-title">{{ state.label }}</span>
                <span class="chat-queue__paused-reason">{{
                  "chat.queue.states.pausedByStopReason" | t
                }}</span>
              </span>
              <span class="chat-queue__actions">
                @if (controls().onQueueClear; as clear) {
                  <button
                    type="button"
                    class="chat-queue__action chat-queue__clear"
                    [attr.aria-label]="'chat.queue.clearPausedQueue' | t"
                    (click)="clear()"
                  >
                    {{ "chat.queue.clearPaused" | t }}
                  </button>
                }
                @if (controls().onQueueResume; as resume) {
                  <button
                    type="button"
                    class="chat-queue__action chat-queue__resume"
                    (click)="resume()"
                  >
                    <svg [appIcon]="icons.play"></svg>
                    <span>{{
                      (list().mixedPause ? "chat.queue.resumePaused" : "chat.queue.resume") | t
                    }}</span>
                  </button>
                }
              </span>
            </div>
          } @else {
            <div class="chat-queue__global-state" [attr.data-chat-queue-global-state]="state.tone">
              {{ state.label }}
            </div>
          }
        }
        <div
          #scroll
          class="chat-queue__scroll"
          [attr.data-scrollable]="scrollable()"
          [attr.data-at-start]="edges().start"
          [attr.data-at-end]="edges().end"
          (dragover)="dragOver($event, scroll)"
          (dragleave)="dragLeave($event, scroll)"
          (dragend)="drag.stop()"
          (drop)="drag.stop()"
          (scroll)="scrolled(scroll)"
        >
          @for (item of list().items; track item.id) {
            <app-chat-queue-item [item]="item" [controls]="controls()" [list]="list()" />
          }
        </div>
      </div>
    }
  `,
  styleUrl: "./styles/queue.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQueue {
  readonly controls = input.required<ChatQueueControls>();

  protected readonly icons = { pause: iconFor("pause"), play: iconFor("play") };
  protected readonly list = computed(() => queueList(this.controls()));
  protected readonly scrollable = computed(() => this.list().items.length > 3);
  protected readonly edges = linkedSignal({
    source: this.scrollable,
    computation: (scrollable) => ({ start: true, end: !scrollable }),
  });
  protected readonly drag = new QueueDragScroll();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.drag.stop());
  }

  protected scrolled(element: HTMLElement): void {
    const { scrollTop, clientHeight, scrollHeight } = element;
    const start = scrollTop <= 1;
    const end = scrollTop + clientHeight >= scrollHeight - 1;
    const edges = this.edges();
    if (edges.start !== start || edges.end !== end) {
      this.edges.set({ start, end });
    }
  }

  protected dragOver(event: DragEvent, element: HTMLElement): void {
    if (event.dataTransfer?.types.includes(QUEUE_DRAG_MIME)) {
      this.drag.update(element, event.clientY);
    }
  }

  protected dragLeave(event: DragEvent, element: HTMLElement): void {
    if (!(event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) {
      this.drag.stop();
    }
  }
}
