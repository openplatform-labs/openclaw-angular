import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { canonicalLobsterLook } from "@ui/components/lobster-pet-identity.ts";
import { LOBSTER_PALETTE_WEIGHTS } from "@ui/components/lobster-pet-palettes.ts";
import { LobsterDirective } from "../brand/lobster.directive";

/** The outline of a character, in the place of an avatar that is not chosen yet. */
@Component({
  selector: "app-lobster-ghost",
  imports: [LobsterDirective],
  template: `<svg standalone [appLobster]="look"></svg>`,
  styles: `
    app-lobster-ghost.lobster-pet {
      position: relative;
      inset: auto;
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 120 / 105;
      color: color-mix(in srgb, var(--text) 12%, var(--bg-elevated));
      opacity: 1;
      pointer-events: none;
      transform: none;

      svg {
        overflow: visible;
      }

      svg :is(path, circle, ellipse, rect, polygon, line, polyline) {
        fill: currentColor !important;
        stroke: currentColor !important;
      }
    }

    @keyframes lobster-ghost-pulse {
      50% {
        opacity: 0.55;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      app-lobster-ghost.lobster-ghost--busy {
        animation: lobster-ghost-pulse 1.6s ease-in-out infinite;
      }
    }

    @media (forced-colors: active) {
      app-lobster-ghost.lobster-pet {
        color: GrayText;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "lobster-pet", "[class.lobster-ghost--busy]": "busy()", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterGhost {
  /** The picture is being made. */
  readonly busy = input(false, { transform: booleanAttribute });
  protected readonly look = canonicalLobsterLook(LOBSTER_PALETTE_WEIGHTS[0][0]);
}
