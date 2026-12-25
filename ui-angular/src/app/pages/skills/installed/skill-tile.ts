import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** The picture of a skill: its image, its emoji, or a book. */
@Component({
  selector: "app-skill-tile",
  imports: [IconDirective],
  template: `
    @if (imageUrl(); as url) {
      <img alt="" loading="lazy" [src]="url" />
    } @else if (emoji()) {
      {{ emoji() }}
    } @else {
      <svg [appIcon]="book"></svg>
    }
  `,
  host: {
    class: "skill-tile",
    "[class.skill-tile--default]": "!imageUrl() && !emoji()",
    "[class.skill-tile--profile]": "profile()",
    "aria-hidden": "true",
  },
  styles: `
    /* From ui/src/styles/skills-discovery.css. */
    :host {
      display: grid;
      flex: none;
      place-items: center;
      box-sizing: border-box;
      width: var(--skill-tile-size, 40px);
      height: var(--skill-tile-size, 40px);
      overflow: hidden;
      border-radius: var(--skill-tile-radius, calc(10px * var(--openclaw-corner-radius-scale)));
      background: var(--skill-tile-surface, color-mix(in srgb, var(--text) 4.5%, transparent));
      color: var(--muted-strong);
      font-size: var(--skill-tile-emoji, 24px);
      line-height: 1;
    }

    img {
      width: 60%;
      height: 60%;
      object-fit: contain;
    }

    /* The picture of a person fills it. */
    :host(.skill-tile--profile) {
      border-radius: var(--radius-full);

      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
    }

    svg {
      width: var(--skill-tile-icon, 18px);
      height: var(--skill-tile-icon, 18px);
    }

    :host(.skill-tile--default) {
      color: color-mix(in srgb, var(--text) 42%, transparent);
    }

    @media (forced-colors: active) {
      :host {
        outline: 1px solid GrayText;
        outline-offset: -1px;
      }

      :host(.skill-tile--default) {
        color: CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillTile {
  readonly emoji = input<string>();
  readonly imageUrl = input<string>();
  readonly profile = input(false, { transform: flag });
  protected readonly book = iconFor("bookOpenText");
}
