import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DebugOverlayEvents, DebugOverlayLanes, DebugOverlayRuns } from "./debug-overlay-activity";
import {
  DebugOverlayCompactText,
  DebugOverlaySection,
  DebugOverlaySectionLoading,
} from "./debug-overlay-loading";
import { DebugOverlayStatusView, DebugOverlayWidget } from "./debug-overlay-status";
import { DebugOverlayStore } from "./debug-overlay.store";

registerEnglishCatalog(registerDebugEnglish);

/** What the overlay shows. It reads from the gateway as long as it is there. */
@Component({
  selector: "openclaw-debug-overlay-content",
  imports: [
    DebugOverlayCompactText,
    DebugOverlayEvents,
    DebugOverlayLanes,
    DebugOverlayRuns,
    DebugOverlaySection,
    DebugOverlaySectionLoading,
    DebugOverlayStatusView,
    DebugOverlayWidget,
    TranslatePipe,
  ],
  providers: [DebugOverlayStore],
  template: `
    @let lanes = store.lanes();
    @let status = store.status();
    @let runs = store.activeRuns();
    @if (minimized()) {
      @if (status.status === "ready") {
        <app-debug-overlay-widget [status]="status.value" [history]="store.history()" />
      } @else {
        <app-debug-overlay-compact-text [loading]="status.status === 'loading'" />
      }
    } @else {
      <app-debug-overlay-section section="lanes" [busy]="lanes.status === 'loading'">
        @switch (lanes.status) {
          @case ("ready") {
            <app-debug-overlay-lanes [value]="lanes.value" [heading]="'debug.overlay.lanes' | t" />
          }
          @case ("loading") {
            <app-debug-overlay-section-loading section="lanes" />
          }
          @default {
            <div class="debug-overlay__empty">{{ "debug.overlay.unavailable" | t }}</div>
          }
        }
      </app-debug-overlay-section>
      <app-debug-overlay-section section="status" [busy]="status.status === 'loading'">
        @switch (status.status) {
          @case ("ready") {
            <app-debug-overlay-status [status]="status.value" [history]="store.history()" />
          }
          @case ("loading") {
            <app-debug-overlay-section-loading section="status" />
          }
          @default {
            <div class="debug-overlay__empty">{{ "debug.overlay.unavailable" | t }}</div>
          }
        }
      </app-debug-overlay-section>
      <app-debug-overlay-section section="active-runs" [busy]="runs.status === 'loading'">
        @switch (runs.status) {
          @case ("ready") {
            <app-debug-overlay-runs [value]="runs.value" />
          }
          @case ("loading") {
            <app-debug-overlay-section-loading section="active-runs" />
          }
          @default {
            <div class="debug-overlay__empty">{{ "debug.overlay.unavailable" | t }}</div>
          }
        }
      </app-debug-overlay-section>
      <app-debug-overlay-section section="events">
        @if (store.connected()) {
          <app-debug-overlay-events />
        } @else {
          <div class="debug-overlay__empty">{{ "debug.overlay.unavailable" | t }}</div>
        }
      </app-debug-overlay-section>
    }
  `,
  styles: `
    :host {
      display: block;
    }

    .debug-overlay__empty {
      color: var(--muted);
      font-size: 11px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayContent {
  readonly minimized = input(false);
  protected readonly store = inject(DebugOverlayStore);

  constructor() {
    effect(() => {
      const minimized = this.minimized();
      untracked(() => this.store.show(minimized));
    });
  }
}
