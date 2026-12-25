import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  untracked,
} from "@angular/core";
import { registerChatToolWidgetsEnglish } from "@ui/i18n/locales/en-chat-tool-widgets.ts";
import type { BoardProvider } from "@ui/lib/board/provider.ts";
import { projectBoardWidgetNames } from "@ui/lib/reactive/board-pins.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { ToastService } from "../../../../core/toasts/toast.service";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerChatToolWidgetsEnglish);

export type WidgetPinTarget = {
  readonly board: BoardProvider;
  readonly name: string;
  readonly viewId: string;
  readonly mcpApp: boolean;
};

/**
 * Puts a widget on the dashboard. It counts as pinned at once and goes back if that fails.
 *
 * Port of ui/src/pages/chat/components/widget-pin-button.tsx.
 */
@Component({
  selector: "app-widget-pin-button",
  imports: [IconButton],
  template: `
    <button
      appIconButton
      class="chat-tool-card__widget-action"
      data-pin-widget
      [icon]="pin"
      [label]="label()"
      [tooltip]="tooltip()"
      [disabled]="saving() || pinned()"
      [attr.data-pinned]="pinned() ? '' : null"
      (click)="save()"
    ></button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetPinButton {
  readonly target = input.required<WidgetPinTarget>();
  readonly title = input<string>();

  private readonly toasts = inject(ToastService);
  private destroyed = false;
  protected readonly pin = iconFor("pin");
  /** Subscribed, not tracked: a tracked read would keep the board connected for good. */
  private readonly boardNames = subscribableSignal(
    () => projectBoardWidgetNames(this.target().board.snapshot$),
    (names) => names.read(),
  );
  private readonly onBoard = computed(() => this.boardNames()?.has(this.target().name) ?? false);
  /** Starts over when the board changes or another widget comes here. */
  private readonly attempt = linkedSignal<unknown, "saving" | "failed" | undefined>({
    source: () => ({ target: this.target(), onBoard: this.onBoard() }),
    computation: () => undefined,
  });
  protected readonly saving = computed(() => this.attempt() === "saving");
  protected readonly pinned = computed(() => !this.saving() && this.onBoard());
  protected readonly label = computed(() =>
    t(
      this.saving()
        ? "chat.toolCards.pinToDashboardPending"
        : this.pinned()
          ? "chat.toolCards.pinnedToDashboard"
          : "chat.toolCards.pinToDashboard",
    ),
  );
  protected readonly tooltip = computed(() =>
    this.attempt() === "failed" && !this.pinned()
      ? t("chat.toolCards.pinToDashboardFailed")
      : this.label(),
  );
  private admitted = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected save(): void {
    const target = this.target();
    if (this.admitted || untracked(this.onBoard)) {
      return;
    }
    this.admitted = true;
    this.attempt.set("saving");
    const title = this.title()?.trim();
    const identity = { name: target.name, ...(title ? { title } : {}) };
    const completion = target.mcpApp
      ? target.board.pinMcpApp({ ...identity, viewId: target.viewId })
      : target.board.pinWidget({ ...identity, docId: target.viewId });
    completion
      .then(
        () => "done" as const,
        () => "failed" as const,
      )
      .then((result) => {
        this.admitted = false;
        if (this.destroyed || this.target() !== target) {
          return;
        }
        this.attempt.set(result === "failed" ? "failed" : undefined);
        if (result === "failed") {
          this.toasts.show({
            severity: "error",
            message: t("chat.toolCards.pinToDashboardFailed"),
          });
        }
      });
  }
}
