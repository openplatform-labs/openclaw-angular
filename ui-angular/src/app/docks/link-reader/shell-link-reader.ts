import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  type Type,
} from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { LazyElementModal } from "../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../shared/ui/lazy-view-error";
import { createPanelViews } from "../../shell/frame/panel-views";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { createShellLinkReader } from "./shell-registration";

/**
 * A dialog takes the focus from the link and gives it back, which opens the card of the link over
 * the dock. So it only shows when loading takes a while.
 */
const LOADING_DIALOG_DELAY_MS = 300;

/**
 * The link reader dock of the shell, whose code loads when something first asks for it:
 *
 *     <app-shell-link-reader />
 *
 * Until it is there and when it cannot be loaded, a dialog says so. A chat has a link reader of its
 * own, so this one goes away there. Import it from this file: index.ts also has the panel.
 */
@Component({
  selector: "app-shell-link-reader",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @if (docksVisible()) {
      @let view = reader.part.view();
      @if (view?.status === "ready") {
        <ng-container [ngComponentOutlet]="view.value" [ngComponentOutletInputs]="inputs" />
      } @else {
        <openclaw-lazy-element-modal
          [state]="waiting()"
          (retry)="reader.part.retry()"
          (dismiss)="reader.part.close()"
        />
      }
    }
  `,
  styles: ":host { display: contents; }",
  host: {
    "data-chat-autotype-exempt": "",
    "[attr.inert]": "frame.view().navDrawerOpen ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellLinkReader {
  private readonly i18n = inject(I18nService);
  protected readonly frame = inject(ShellFrame);
  protected readonly docksVisible = createPanelViews(this.frame).docksVisible;
  protected readonly reader = createShellLinkReader<Type<unknown>>({
    frame: this.frame,
    load: async () => (await import("./panel/link-reader-panel-host")).LinkReaderPanelHost,
  });
  protected readonly inputs = { inputs: this.reader.inputs, mounted: this.reader.mounted };
  private readonly loading = computed(() => this.reader.part.view()?.status === "loading");
  private readonly slow = signal(false);
  protected readonly waiting = computed<LazyElementState | undefined>(() => {
    const view = this.reader.part.view();
    const element = { label: this.i18n.t("linkReader.title") };
    switch (view?.status) {
      case "loading":
        return this.slow() ? { status: "loading", element } : undefined;
      case "error":
        return { status: "error", element, error: view.error, stale: view.stale };
      default:
        return undefined;
    }
  });

  constructor() {
    effect((onCleanup) => {
      if (this.loading()) {
        const timer = setTimeout(() => this.slow.set(true), LOADING_DIALOG_DELAY_MS);
        onCleanup(() => {
          clearTimeout(timer);
          this.slow.set(false);
        });
      }
    });
  }
}
