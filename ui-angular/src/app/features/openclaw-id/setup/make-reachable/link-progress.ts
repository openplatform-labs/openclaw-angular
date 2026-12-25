import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import circleDash from "@carbon/icons/es/circle-dash/16.js";
import information from "@carbon/icons/es/information/16.js";
import warning from "@carbon/icons/es/warning/16.js";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import { LINK_STEPS } from "@ui/lib/openclaw-id/link-steps.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Tooltip, type TooltipOptions } from "../../../../shared/floating/tooltip.directive";
import { Spinner } from "../../../../shared/ui/spinner";
import { AddressMessage } from "./address-message";
import type { MakeReachableState } from "./make-reachable.state";
import { MotionMark } from "./setup-motion";

/** The steps of the link. A step that needs attention explains itself behind its sign. */
@Component({
  selector: "app-link-progress",
  imports: [AddressMessage, IconDirective, MotionMark, Spinner, Tooltip, TranslatePipe],
  template: `
    @let names = { name: name(), host: hostname() };
    @let kind = setup().step().kind;
    @if (kind === "done") {
      <p>
        <app-address-message
          [message]="'openclawId.doneBody' | t: { host: hostname() }"
          [hostname]="hostname()"
        />
      </p>
    } @else if (kind !== "failed") {
      <p>{{ "openclawId.linkingTitle" | t: { name: name() } }}</p>
    }
    <ol class="openclaw-id-steps">
      @for (id of steps; track id) {
        @let state = setup().links()[id].state;
        <li class="openclaw-id-steps__item" [attr.data-state]="state">
          <span>{{ "openclawId.step_" + id | t: names }}</span>
          <span class="openclaw-id-steps__mark" appMotionMark>
            @switch (state) {
              @case ("running") {
                <app-spinner [size]="16" />
              }
              @case ("warning") {
                @if (setup().linkError(id); as error) {
                  <button
                    type="button"
                    [attr.aria-label]="error.message"
                    [appTooltip]="explanation"
                    [appTooltipOptions]="tooltip"
                  >
                    <svg [appIcon]="icons.information"></svg>
                  </button>
                  <ng-template #explanation>
                    <span class="tip">
                      <span>{{ error.message }}</span>
                      @if (error.detail) {
                        <code [attr.tabindex]="error.detail.length > 160 ? 0 : null">{{
                          error.detail
                        }}</code>
                      }
                    </span>
                  </ng-template>
                }
              }
              @case ("done") {
                <svg [appIcon]="icons.checkmark"></svg>
              }
              @case ("failed") {
                <svg [appIcon]="icons.warning"></svg>
              }
              @default {
                <svg [appIcon]="icons.circleDash"></svg>
              }
            }
          </span>
        </li>
      }
    </ol>
  `,
  // The list of ui/src/components/openclaw-id/make-reachable-dialog.css. Carbon's progress
  // indicator has no state for a warning and no place for its explanation.
  styles: `
    p {
      margin: 0;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    ol {
      display: grid;
      margin: 14px 0 0;
      padding: 4px 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--secondary);
      list-style: none;
    }

    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 28px;
      gap: 12px;
      align-items: center;
      min-height: 38px;
      padding: 5px 8px 5px 14px;
      line-height: 18px;
      overflow-wrap: anywhere;
    }

    li[data-state="waiting"] {
      color: var(--muted);
    }

    .openclaw-id-steps__mark,
    button {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      color: var(--muted);
    }

    [data-state="running"] > .openclaw-id-steps__mark {
      color: var(--text);
    }

    [data-state="done"] > .openclaw-id-steps__mark {
      color: var(--ok);
    }

    [data-state="warning"] > .openclaw-id-steps__mark {
      color: var(--warn);
    }

    [data-state="failed"] > .openclaw-id-steps__mark {
      color: var(--danger);
    }

    button {
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: inherit;
      cursor: var(--cursor-action);
      transition: background 140ms ease;

      &:hover,
      &:focus-visible {
        background: color-mix(in srgb, currentColor 13%, transparent);
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
      }
    }

    .tip {
      display: grid;
      gap: 5px;
      max-width: 272px;
      font-size: var(--control-ui-text-xs);
      line-height: 17px;
      text-wrap: pretty;

      code {
        display: block;
        max-height: 112px;
        overflow: auto;
        font-family: var(--mono);
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }
    }

    .openclaw-id-steps__mark.chg {
      animation: mark-in 260ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    @keyframes mark-in {
      from {
        opacity: 0;
        scale: 0.6;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .openclaw-id-steps__mark.chg {
        animation: none;
      }
    }
  `,
  host: { role: "status", "aria-live": "polite", "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkProgress {
  readonly setup = input.required<MakeReachableState>();
  readonly hostname = input.required<string>();

  protected readonly steps = LINK_STEPS;
  protected readonly icons = { checkmark, circleDash, information, warning };
  protected readonly tooltip: TooltipOptions = { placement: "top-end", openOnClick: true };
  protected readonly name = computed(() => clawNameFromHostname(this.hostname()));
}
