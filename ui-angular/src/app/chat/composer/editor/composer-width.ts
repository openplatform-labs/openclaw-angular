import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { ComposerWidthEdge } from "./composer-width-edge";
import { transcriptColumnWidth, type ComposerWidthOptions } from "./composer-width-options";

/**
 * The width of the composer and the messages, and the edge that changes it. It stands in the
 * composer shell, which must be positioned:
 *
 *     <div #shell class="agent-chat__composer-shell">
 *       <div #field class="agent-chat__input">...</div>
 *       <openclaw-composer-width [options]="chatProps()" [shell]="shell" [field]="field" />
 *     </div>
 *
 * The edge is loaded when the pointer or a key first reaches the shell. Port of `ComposerWidthEdge`
 * in ui/src/pages/chat/components/chat-composer-width-ref.tsx.
 */
@Component({
  selector: "openclaw-composer-width",
  imports: [ComposerWidthEdge],
  template: `
    @if (options().onComposerWidthChange) {
      @defer (when wanted()) {
        <div
          openclawComposerWidthEdge
          [options]="options()"
          [shell]="shell()"
          [field]="field()"
        ></div>
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerWidth {
  readonly options = input.required<ComposerWidthOptions>();
  readonly shell = input.required<HTMLElement>();
  /** The box that the edge stands beside. */
  readonly field = input.required<HTMLElement>();

  protected readonly wanted = signal(false);

  constructor() {
    afterRenderEffect((onCleanup) => {
      const shell = this.shell();
      if (!this.wanted()) {
        const want = () => this.wanted.set(true);
        const stops = [listen(shell, "pointerenter", want), listen(shell, "keydown", want)];
        onCleanup(() => stops.forEach((stop) => stop()));
      }
    });

    // A chosen width reaches over the transcript at most, not over the panel beside it.
    const capped = computed(() => {
      const { onComposerWidthChange, chatMessageMaxWidth } = this.options();
      return Boolean(onComposerWidthChange && chatMessageMaxWidth);
    });
    const transcript = computed(() => this.options().getTranscriptElement?.() ?? null);
    const cap = () => {
      if (untracked(capped)) {
        const element = untracked(transcript);
        untracked(this.shell).style.setProperty(
          "max-width",
          element?.isConnected
            ? `min(var(--chat-thread-max-width), max(48rem, ${transcriptColumnWidth(element)}px))`
            : null,
        );
      }
    };
    afterRenderEffect((onCleanup) => {
      const shell = this.shell();
      transcript();
      if (capped()) {
        cap();
        onCleanup(() => shell.style.removeProperty("max-width"));
      }
    });
    createResizeObserver(() => {
      const element = transcript();
      return capped() ? [this.shell(), ...(element ? [element] : [])] : [];
    }, cap);
    inject(DestroyRef).onDestroy(listen(window, "resize", cap));
  }
}
