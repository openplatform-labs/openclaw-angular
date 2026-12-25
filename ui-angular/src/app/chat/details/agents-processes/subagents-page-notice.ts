import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  input,
} from "@angular/core";
import type { SubagentsPanelData } from "@ui/pages/chat/subagents-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";

/** Says that more subagents could not be loaded. After the retry the list keeps the focus. */
@Component({
  selector: "app-subagents-page-notice",
  imports: [Button, TranslatePipe],
  template: `
    @if (data()().pageError; as error) {
      <div class="chat-subagents__error" role="alert">
        <span>{{ error }}</span>
        <button
          appButton
          kind="tertiary"
          type="button"
          (blur)="blurred($event.target)"
          (click)="retry($event)"
        >
          {{ "common.retry" | t }}
        </button>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentsPageNotice {
  readonly data = input.required<() => SubagentsPanelData>();
  readonly listPresented = input.required<boolean>();
  readonly scrollPort = input<HTMLElement>();

  private readonly injector = inject(Injector);
  private focused: HTMLButtonElement | undefined;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  /** A button that is removed loses the focus too. Only a reader who leaves it cancels. */
  protected blurred(button: EventTarget | null): void {
    queueMicrotask(() => {
      if (this.focused?.isConnected && this.focused === button) {
        this.focused = undefined;
      }
    });
  }

  protected retry({ currentTarget: button }: Event): void {
    if (!(button instanceof HTMLButtonElement)) {
      return;
    }
    const owner = this.data()();
    const { retired } = owner;
    const scrollPort = this.scrollPort();
    const page = button.ownerDocument;
    this.focused = page.activeElement === button ? button : undefined;
    void owner.retryPage().then(() => {
      if (!scrollPort || this.destroyed) {
        return;
      }
      afterNextRender(
        () => {
          if (
            this.focused === button &&
            this.data()() === owner &&
            owner.retired === retired &&
            this.listPresented() &&
            !button.isConnected &&
            page.activeElement === page.body &&
            scrollPort.isConnected
          ) {
            this.focused = undefined;
            scrollPort.focus({ preventScroll: true });
          }
        },
        { injector: this.injector },
      );
    });
  }
}
