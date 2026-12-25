import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ComponentRef,
  effect,
  inject,
  InjectionToken,
  input,
  output,
  untracked,
  viewChild,
  ViewContainerRef,
} from "@angular/core";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import type { ChatInputRegion } from "@ui/app/chat-input-owner.ts";
import type { PaneSessionChangeOptions } from "@ui/pages/chat/chat-pane-shared.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import type { ChatPaneInputs } from "../../contracts/chat-pane";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * The chat pane, whose element is `<openclaw-chat-pane>`. It comes from outside, because the pane
 * has this panel in it. `provideBackgroundPanels` sets it.
 */
export const SUBAGENT_PANE = new InjectionToken<LazyComponent<unknown>>("SubagentPane");

type ReaderInputs = Pick<
  ChatPaneInputs,
  | "paneId"
  | "presentationId"
  | "sessionKey"
  | "agentId"
  | "inputRegion"
  | "viewport"
  | "compact"
  | "active"
  | "presented"
  | "subagentReader"
  | "onPaneSessionChange"
>;

/** The conversation of one subagent: a small chat pane with a header that goes back to the list. */
@Component({
  selector: "app-subagent-reader",
  imports: [LazyViewError, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @if (pane.failure(); as failure) {
      <app-lazy-view-error [error]="failure.error" [stale]="failure.stale" (retry)="pane.load()" />
    } @else if (!pane.component()) {
      <app-panel-loading-skeleton variant="chat" [label]="'common.loading' | t" />
    }
    <ng-container #slot />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentReader {
  readonly paneId = input.required<string>();
  readonly presentationId = input.required<string>();
  readonly sessionKey = input.required<string>();
  readonly agentId = input.required<string>();
  readonly inputRegion = input.required<ChatInputRegion>();
  readonly presented = input.required<boolean>();
  readonly mobile = input.required<boolean>();
  readonly onSessionSelect =
    input<(sessionKey: string, options?: PaneSessionChangeOptions) => boolean | void>();
  readonly back = output();

  protected readonly pane = inject(SUBAGENT_PANE);
  private readonly slot = viewChild.required("slot", { read: ViewContainerRef });
  private readonly reader = { onBack: () => this.back.emit() };
  private readonly viewport = computed(() => ({ mergedChrome: this.mobile() }));
  private readonly paneInputs = computed((): ReaderInputs => ({
    paneId: this.paneId(),
    presentationId: this.presentationId(),
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
    inputRegion: this.inputRegion(),
    viewport: this.viewport(),
    compact: true,
    active: false,
    presented: this.presented(),
    subagentReader: this.reader,
    onPaneSessionChange: this.changeSession,
  }));
  private readonly changeSession: ReaderInputs["onPaneSessionChange"] = (_paneId, key, options) =>
    untracked(this.onSessionSelect)?.(key, options);
  private shown: { ref: ComponentRef<unknown>; inputs: Partial<ReaderInputs> } | undefined;

  constructor() {
    this.pane.load();
    effect(() => {
      const component = this.pane.component();
      const inputs = this.paneInputs();
      const slot = this.slot();
      if (!component) {
        return;
      }
      untracked(() => {
        if (!this.shown) {
          const ref = slot.createComponent(component);
          const element: HTMLElement = ref.location.nativeElement;
          element.classList.add("chat-subagents__detail-pane");
          this.shown = { ref, inputs: {} };
        }
        const { ref, inputs: previous } = this.shown;
        for (const [name, value] of Object.entries(inputs)) {
          if (!Object.is(Reflect.get(previous, name), value)) {
            ref.setInput(name, value);
          }
        }
        this.shown.inputs = inputs;
      });
    });
  }
}
