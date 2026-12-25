import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  DEBUG_OVERLAY_SECTION_HEADERS,
  type DebugOverlaySectionId,
} from "@ui/pages/debug/debug-overlay-loading.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";

registerEnglishCatalog(registerDebugEnglish);

/** Keeps the place of a section while it is read for the first time. */
@Component({
  selector: "app-debug-overlay-section-loading",
  imports: [TranslatePipe],
  template: `
    <div role="status" [attr.aria-label]="'common.loading' | t">
      <div class="content" aria-hidden="true">
        @switch (section()) {
          @case ("status") {
            <div class="vitals">
              @for (metric of ["cpu", "memory", "delayP99"]; track metric) {
                <div class="vital">
                  <span>{{ "debug.overlay." + metric | t }}</span>
                  <div class="skeleton value"></div>
                  <div class="skeleton line"></div>
                </div>
              }
            </div>
          }
          @case ("lanes") {
            <div class="lanes">
              @for (column of ["lane", "active", "queued", "blocked"]; track column) {
                <span>{{ "debug.lanes." + column | t }}</span>
              }
              @for (cell of cells; track cell) {
                <div class="skeleton line"></div>
              }
            </div>
          }
          @default {
            <div class="rows">
              @for (row of rows(); track row) {
                <div class="skeleton line"></div>
              }
            </div>
          }
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    /* What arrives at once does not flash. */
    .content {
      animation: app-debug-overlay-appear 120ms 180ms both;
    }

    @keyframes app-debug-overlay-appear {
      from {
        opacity: 0;
      }
    }

    .lanes {
      display: grid;
      grid-template-columns: 2fr repeat(3, 1fr);
      gap: 15px 18px;
      align-items: center;
      padding: 6px 8px;
      color: var(--muted);
      font-size: 11px;
    }

    .line {
      height: 8px;
      border-radius: var(--radius-sm);
    }

    .vitals {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 8px;
    }

    .vital {
      display: grid;
      gap: 10px;
      min-width: 0;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-muted);
      color: var(--muted);
      font-size: 11px;

      .line {
        width: 70%;
      }
    }

    .value {
      width: 48%;
      height: 20px;
    }

    .rows {
      display: grid;
      gap: 9px;
      padding-top: 3px;

      .line {
        width: 46%;

        &:nth-child(2) {
          width: 65%;
        }
      }
    }

    @media (max-width: 560px) {
      .vitals {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlaySectionLoading {
  readonly section = input.required<DebugOverlaySectionId>();
  protected readonly cells = Array.from({ length: 12 }, (_, index) => index);
  protected readonly rows = computed(() => (this.section() === "events" ? [0, 1, 2] : [0, 1]));
}

/** One part of the overlay, with its title. */
@Component({
  selector: "app-debug-overlay-section",
  imports: [TranslatePipe],
  template: `
    <section class="debug-overlay__section" [attr.aria-busy]="busy() ? 'true' : 'false'">
      <h3>{{ headers[section()].titleKey | t }}</h3>
      <ng-content />
    </section>
  `,
  styles: `
    :host {
      display: block;

      &:not(:last-child) {
        border-bottom: 1px solid var(--border);
      }
    }

    section {
      padding: 12px 14px 14px;
    }

    h3 {
      margin: 0 0 8px;
      color: var(--muted);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlaySection {
  readonly section = input.required<DebugOverlaySectionId>();
  readonly busy = input(false, { transform: flag });
  protected readonly headers = DEBUG_OVERLAY_SECTION_HEADERS;
}

/** The body of the small overlay while it has no readings. */
@Component({
  selector: "app-debug-overlay-compact-text",
  imports: [TranslatePipe],
  template: `
    <div class="debug-overlay__compact-loading" role="status">
      {{ (loading() ? "common.loading" : "debug.overlay.unavailable") | t }}
    </div>
  `,
  styles: `
    div {
      display: grid;
      place-items: center;
      min-height: 50px;
      color: var(--muted);
      font-size: 12px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayCompactText {
  readonly loading = input(false, { transform: flag });
}

/** The body of the overlay while its code loads. */
@Component({
  selector: "app-debug-overlay-loading",
  imports: [DebugOverlayCompactText, DebugOverlaySection, DebugOverlaySectionLoading],
  template: `
    @if (minimized()) {
      <app-debug-overlay-compact-text loading />
    } @else {
      @for (id of sections; track id) {
        <app-debug-overlay-section busy [section]="id">
          <app-debug-overlay-section-loading [section]="id" />
        </app-debug-overlay-section>
      }
    }
  `,
  styles: ":host { display: block; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayLoading {
  readonly minimized = input(false);
  protected readonly sections = Object.values(DEBUG_OVERLAY_SECTION_HEADERS).map(({ id }) => id);
}
