import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, type Type } from "@angular/core";
import { I18nService } from "../../core/i18n/i18n.service";
import { LazyElementModal } from "../../shared/dialogs/lazy-element-modal";
import type { LazyElementState } from "../../shared/ui/lazy-view-error";
import { ShellFrame } from "../../shell/frame/shell-frame";
import { createShellTerminal } from "./registration";

/**
 * The terminal dock of the shell, whose code loads when something first asks for it:
 *
 *     <app-shell-terminal />
 *
 * Until it is there and when it cannot be loaded, a dialog says so. Import it from this file:
 * index.ts also has the panel itself.
 */
@Component({
  selector: "app-shell-terminal",
  imports: [LazyElementModal, NgComponentOutlet],
  template: `
    @let view = terminal.part.view();
    @if (view?.status === "ready") {
      <ng-container [ngComponentOutlet]="view.value" [ngComponentOutletInputs]="inputs" />
    } @else {
      <openclaw-lazy-element-modal
        [state]="waiting()"
        (retry)="terminal.part.retry()"
        (dismiss)="terminal.part.close()"
      />
    }
  `,
  styles: ":host { display: contents; }",
  host: { "[attr.inert]": "frame.view().navDrawerOpen ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellTerminal {
  private readonly i18n = inject(I18nService);
  protected readonly frame = inject(ShellFrame);
  protected readonly terminal = createShellTerminal<Type<unknown>>({
    frame: this.frame,
    load: async () => (await import("./terminal-panel-host")).TerminalPanelHost,
  });
  protected readonly inputs = { inputs: this.terminal.inputs, mounted: this.terminal.mounted };
  protected readonly waiting = computed<LazyElementState | undefined>(() => {
    const view = this.terminal.part.view();
    const element = { label: this.i18n.t("terminal.title") };
    switch (view?.status) {
      case "loading":
        return { status: "loading", element };
      case "error":
        return { status: "error", element, error: view.error, stale: view.stale };
      default:
        return undefined;
    }
  });
}
