import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  type Type,
  untracked,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SidebarAttention } from "../../attention/sidebar-attention";
import { createFrameView } from "../../frame/frame-view";
import { ShellFrame } from "../../frame/shell-frame";
import { LazyPart } from "../../outlet/lazy-part";
import { loadUpdateCard } from "./slots";

/**
 * What the sidebar cannot show while it is hidden, above the page: the button with the issues, and
 * the card of a newer build. Port of FloatingUpdateCard. A newer build may no longer serve the code
 * of the card, so a notice that needs none stands in.
 */
@Component({
  selector: "app-shell-floating-notices",
  imports: [Button, InlineAlert, NgComponentOutlet, SidebarAttention, TranslatePipe],
  template: `
    @let shown = notices();
    @if (shown.attention) {
      <openclaw-sidebar-attention class="sidebar-attention--floating" [navigate]="navigate" />
    }
    @if (shown.update) {
      @let state = card.state();
      @if (state.status === "ready") {
        <div class="sidebar-update-card--floating">
          <ng-container
            [ngComponentOutlet]="state.value"
            [ngComponentOutletInputs]="cardInputs()"
          />
        </div>
      } @else if (state.status === "error") {
        <app-inline-alert
          compact
          class="notice"
          tone="info"
          [heading]="'connection.workspace.reload.title' | t"
        >
          {{ "connection.workspace.reload.description" | t }}
          <button appButton data-alert-action type="button" size="sm" (click)="reload()">
            {{ "connection.workspace.reloadAction" | t }}
          </button>
        </app-inline-alert>
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .notice {
      position: fixed;
      inset-block-start: calc(var(--safe-area-top, 0px) + 56px);
      inset-inline-start: 50%;
      z-index: 45;
      max-width: min(520px, calc(100vw - 24px));
      background: var(--popover);
      box-shadow: var(--shadow-md);
      translate: -50% 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellFloatingNotices {
  private readonly frame = inject(ShellFrame);
  protected readonly notices = createFrameView(this.frame).floatingNotices;
  protected readonly navigate = this.frame.shellNavigation.navigate;
  protected readonly card = new LazyPart<Type<unknown>>({
    load: loadUpdateCard,
    reloadsWhenStale: true,
  });
  protected readonly cardInputs = computed(() => {
    const { updateRun, statusBanner, refreshRequired, onRefresh } =
      this.frame.view().floatingUpdateCard;
    return {
      props: {
        updateRun: updateRun ?? null,
        statusBanner: statusBanner ?? null,
        refreshRequired,
        onRefresh,
      },
    };
  });

  constructor() {
    effect(() => {
      if (this.notices().update) {
        untracked(() => this.card.open());
      }
    });
  }

  protected reload(): void {
    void this.frame.refreshControlUi();
  }
}
