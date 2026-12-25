import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { registerSessionTitleTarget } from "@ui/components/markdown-link-display.ts";
import type { ChatRowDisplay } from "@ui/lib/chat/row-display-facts.ts";

const modified = (event: MouseEvent | KeyboardEvent) =>
  event.metaKey || event.ctrlKey || event.altKey;

/**
 * A link to another session. Its label becomes the title of the session as soon as that is known.
 * The text styles around it (`.chat-text`, `.sidebar-markdown`, …) decide how it looks.
 */
@Component({
  selector: "app-session-link",
  template: `
    <a
      #target
      class="markdown-session-link"
      role="link"
      tabindex="0"
      [class.markdown-session-link--titled]="titled()"
      [class.markdown-session-link--agent]="agent()"
      [attr.data-session-key]="sessionKey()"
      [attr.href]="href()"
      (click)="click($event)"
      (keydown)="keydown($event)"
      ><span #text class="session-label" [textContent]="label()"></span
    ></a>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionLink {
  readonly sessionKey = input<string>();
  readonly label = input.required<string>();
  readonly titled = input(false, { transform: booleanAttribute });
  readonly agent = input(false, { transform: booleanAttribute });
  readonly href = input<string>();
  readonly display = input<ChatRowDisplay>();
  /** Opens the session inside the page. Without it the browser follows `href`. */
  readonly open = input<() => void>();

  private readonly target = viewChild.required<ElementRef<HTMLAnchorElement>>("target");
  private readonly text = viewChild.required<ElementRef<HTMLSpanElement>>("text");

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() =>
      destroyRef.onDestroy(
        registerSessionTitleTarget(
          this.target().nativeElement,
          this.text().nativeElement,
          this.display(),
        ),
      ),
    );
  }

  protected click(event: MouseEvent): void {
    const open = this.open();
    if (open && !modified(event) && !event.shiftKey) {
      event.preventDefault();
      open();
    }
  }

  protected keydown(event: KeyboardEvent): void {
    const open = this.open();
    if (open && event.key === " " && !modified(event)) {
      event.preventDefault();
      open();
    }
  }
}
