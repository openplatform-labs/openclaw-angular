import {
  afterRenderEffect,
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  createComponent,
  effect,
  EnvironmentInjector,
  type Injector,
  input,
  inputBinding,
  type Signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { observeResize } from "@ui/lib/reactive/observers.ts";
import { SessionHovercard, type SessionHovercardInput } from "./session-hovercard";

export type SessionHovercardFrame = {
  /** Equal for frames that show the same. */
  readonly revision: string;
  readonly input: SessionHovercardInput;
  /** Runs when the frame is in the document. */
  readonly commit: (card: HTMLDivElement) => void;
};

@Component({
  selector: "app-session-hovercard-contents",
  imports: [SessionHovercard],
  template: `
    @let shown = frame().input;
    <app-session-hovercard
      [row]="shown.row"
      [title]="shown.title"
      [selfUserId]="shown.selfUserId"
      [avatarAuth]="shown.avatarAuth"
      [personActivity]="shown.personActivity"
      [pullRequests]="shown.pullRequests"
      [progressCard]="shown.progressCard"
      [connected]="shown.connected"
    />
  `,
  styleUrl: "./styles/session-progress-hovercard.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionHovercardContents {
  readonly card = input.required<HTMLDivElement>();
  readonly frame = input.required<SessionHovercardFrame>();

  constructor() {
    effect(() => this.card().setAttribute("aria-label", t("sessionHovercard.ariaLabel")));
    afterRenderEffect(() => {
      const frame = this.frame();
      untracked(() => frame.commit(this.card()));
    });
  }
}

/** Fills a card of `createPortaledHovercard()`. Call `resized` places the card anew. */
export function mountSessionHovercard(
  card: HTMLDivElement,
  frame: Signal<SessionHovercardFrame>,
  injector: Injector,
  resized: () => void,
): () => void {
  const hostElement = card.appendChild(document.createElement("app-session-hovercard-contents"));
  const contents = createComponent(SessionHovercardContents, {
    environmentInjector: injector.get(EnvironmentInjector),
    elementInjector: injector,
    hostElement,
    bindings: [inputBinding("card", () => card), inputBinding("frame", frame)],
  });
  injector.get(ApplicationRef).attachView(contents.hostView);
  contents.changeDetectorRef.detectChanges();
  // The note of the agent is cut to its lines after it was measured.
  const stopResize = observeResize([card], resized);
  return () => {
    stopResize();
    contents.destroy();
    hostElement.remove();
  };
}
