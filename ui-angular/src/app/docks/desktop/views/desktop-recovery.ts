import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import { DesktopStatusSurface } from "./desktop-status-surface";
import { retainContentFocus } from "./retain-content-focus";

/** After a lost connection or a failed list: what happened, and a button to try again. */
@Component({
  selector: "app-desktop-recovery",
  imports: [Button, DesktopStatusSurface, TranslatePipe],
  template: `
    @let recovery = panel.view().content.recovery;
    @if (shown.desktop()) {
      <app-desktop-status-surface
        [heading]="headingKey() | t"
        [description]="recovery.reason ?? ''"
      >
        <button
          #retryButton
          appButton
          type="button"
          kind="secondary"
          class="desktop-button"
          [icon]="refreshIcon"
          (click)="retry($event)"
        >
          {{ retryKey() | t }}
        </button>
      </app-desktop-status-surface>
    } @else {
      <div class="desktop-status">
        @if (!inventoryError()) {
          <div>
            {{
              recovery.reason
                ? ("desktop.disconnected" | t: { reason: recovery.reason })
                : ("desktop.disconnectedClean" | t)
            }}
          </div>
        }
        <button
          #retryButton
          appButton
          type="button"
          class="desktop-button desktop-button--primary"
          (click)="retry($event)"
        >
          {{ retryKey() | t }}
        </button>
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopRecovery {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly refreshIcon = DESKTOP_ICONS.refresh;
  private readonly retryButton = viewChild("retryButton", {
    read: ElementRef<HTMLButtonElement>,
  });
  protected readonly inventoryError = computed(() => this.shown.state() === "inventory-error");
  protected readonly retryKey = computed(() =>
    this.inventoryError() ? "common.retry" : "desktop.reconnect",
  );
  protected readonly headingKey = computed(() => {
    if (this.inventoryError()) {
      return "desktop.inventoryError";
    }
    switch (this.panel.view().content.recovery.kind) {
      case "error":
        return "desktop.connectionError";
      case "lost":
        return "desktop.connectionLost";
      default:
        return "desktop.disconnectedClean";
    }
  });

  constructor() {
    afterRenderEffect(() => {
      const button = this.retryButton()?.nativeElement;
      if (!this.inventoryError() && this.panel.view().content.recovery.kind === "closed") {
        this.panel.reconnectButton = button;
      }
    });
  }

  protected retry(event: Event): void {
    if (!this.inventoryError()) {
      retainContentFocus(event);
    }
    this.panel.view().content.recovery.onRetry();
  }
}
