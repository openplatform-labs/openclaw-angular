import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  signal,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { ChatSearchText } from "../notices/chat-search-text";
import { injectPresented } from "../../tools/cards/presented";
import { messageOverflowRef } from "../../transcript/view/message-overflow";
import { flag } from "../../../shared/carbon/carbon-element";
import { DisclosureToggle } from "./disclosure-toggle";
import { useMessageStyles } from "./message-styles";

let instances = 0;

/**
 * The short description of a forwarded message, with the original behind "Show more". Without
 * `onToggle` it keeps its state itself.
 */
@Component({
  selector: "app-forwarded-description-disclosure",
  imports: [ChatSearchText, DisclosureToggle, NgTemplateOutlet],
  template: `
    <div #frame class="chat-message-disclosure__content">
      <div
        #text
        appChatSearchText
        class="chat-text chat-message-disclosure__description"
        dir="auto"
      >
        {{ singleLine() }}
      </div>
    </div>
    <div #original tabindex="-1" [id]="originalId" [hidden]="!open()">
      @if (open()) {
        <div class="chat-message-disclosure__original">
          <ng-container [ngTemplateOutlet]="content()" />
        </div>
      }
    </div>
    @if (!searchResult()) {
      <button
        #toggle
        appDisclosureToggle
        [expanded]="open()"
        [controls]="originalId"
        (click)="change()"
      ></button>
    }
  `,
  host: {
    class: "chat-message-disclosure chat-message-disclosure--description",
    "[class.is-expanded]": "open()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForwardedDescriptionDisclosure {
  readonly description = input.required<string>();
  /** The original message. */
  readonly content = input.required<TemplateRef<unknown>>();
  readonly expanded = input<boolean>();
  readonly searchResult = input(false, { transform: flag });
  readonly onToggle = input<(wasExpanded: boolean) => void>();

  protected readonly originalId = `chat-original-${(instances += 1)}`;
  private readonly localExpanded = signal(false);
  protected readonly open = computed(
    () =>
      this.searchResult() ||
      (this.onToggle() ? this.expanded() : (this.expanded() ?? this.localExpanded())) ||
      false,
  );
  /** Line and paragraph separators would break the preview. */
  protected readonly singleLine = computed(() =>
    this.description().replace(/[\u2028\u2029]/gu, " "),
  );
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>("frame");
  private readonly text = viewChild.required<ElementRef<HTMLElement>>("text");
  private readonly original = viewChild.required<ElementRef<HTMLElement>>("original");
  private readonly toggle = viewChild<unknown, ElementRef<HTMLElement>>("toggle", {
    read: ElementRef,
  });

  constructor() {
    useMessageStyles();
    const measure = messageOverflowRef({
      expanded: this.open,
      presented: injectPresented(),
      plainTextPreview: () => true,
      toggle: () => this.toggle()?.nativeElement,
      text: () => this.text().nativeElement,
    });
    effect(() => measure(this.frame().nativeElement));
  }

  protected change(): void {
    const wasOpen = this.open();
    const onToggle = this.onToggle();
    if (onToggle) {
      onToggle(wasOpen);
    } else {
      this.localExpanded.update((open) => !open);
    }
    const toggle = this.toggle()?.nativeElement;
    const focused = () => toggle?.ownerDocument.activeElement === toggle;
    if (wasOpen || focused()) {
      requestAnimationFrame(() => {
        if (wasOpen && !this.open()) {
          toggle?.scrollIntoView({ block: "nearest" });
        } else if (!wasOpen && focused()) {
          this.original().nativeElement.focus({ preventScroll: true });
        }
      });
    }
  }
}
