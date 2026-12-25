import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { formatNumber } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SkillTile } from "../installed/skill-tile";
import type { SkillDiscoveryEntry } from "./skill-catalog";

registerEnglishCatalog(registerSkillLibraryEnglish);

const TILES = 5;
const NAMES = 12;

/** What is installed, in one line above the catalog. A click shows the whole list. */
@Component({
  selector: "button[appInstalledShelf]",
  imports: [IconDirective, SkillTile, TranslatePipe],
  template: `
    <span class="stack" aria-hidden="true">
      @for (entry of tiles(); track entry.id) {
        <app-skill-tile [emoji]="entry.skill?.emoji" />
      }
    </span>
    <span class="text">
      <strong
        >{{ "skillGroups.installed" | t }} (<data [value]="entries().length">{{ count() }}</data
        >)</strong
      >
      <span class="names" aria-hidden="true">{{ names() }}</span>
    </span>
    <svg class="chevron" [appIcon]="chevron"></svg>
  `,
  host: { type: "button", class: "skill-installed-shelf" },
  styles: `
    /* From ui/src/styles/skills-discovery.css. */
    :host {
      display: flex;
      gap: 14px;
      align-items: center;
      width: 100%;
      min-height: 60px;
      padding: 0 18px 0 14px;
      border: 0;
      border-radius: calc(16px * var(--openclaw-corner-radius-scale));
      background: var(--card);
      box-shadow:
        0 0 0 1px color-mix(in srgb, var(--text) 6%, transparent),
        0 1px 2px color-mix(in srgb, var(--text) 4%, transparent);
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: var(--cursor-action);

      &:hover {
        box-shadow:
          0 0 0 1px color-mix(in srgb, var(--text) 9%, transparent),
          0 2px 8px color-mix(in srgb, var(--text) 6%, transparent);
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: 2px;
      }
    }

    .stack {
      display: flex;
      flex: none;
    }

    app-skill-tile {
      --skill-tile-size: 32px;
      --skill-tile-emoji: 19px;
      --skill-tile-icon: 16px;
      --skill-tile-surface: color-mix(in srgb, var(--text) 5%, var(--card));

      box-shadow: 0 0 0 2.5px var(--card);

      &:not(:first-child) {
        margin-inline-start: -8px;
      }
    }

    .text {
      display: flex;
      flex: 1 1 0;
      gap: 12px;
      align-items: baseline;
      min-width: 0;
    }

    strong {
      flex: none;
      color: var(--text-strong);
      font-size: 15px;
      font-weight: 650;
      letter-spacing: -0.01em;
    }

    .names {
      min-width: 0;
      overflow: hidden;
      color: var(--muted);
      font-size: 13.5px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .chevron {
      flex: none;
      color: var(--muted);

      &:dir(rtl) {
        scale: -1 1;
      }
    }

    :host(:hover) .chevron {
      color: var(--text-strong);
    }

    @media (max-width: 640px) {
      :host {
        gap: 12px;
        padding: 0 14px 0 12px;
      }

      .names {
        display: none;
      }
    }

    @media (forced-colors: active) {
      :host {
        outline: 1px solid ButtonBorder;
        outline-offset: -1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstalledShelf {
  readonly entries = input.required<readonly SkillDiscoveryEntry[]>();

  protected readonly chevron = chevronRight;
  /** Those with a picture of their own come first. */
  protected readonly tiles = computed(() =>
    this.entries()
      .toSorted(
        (left, right) => Number(Boolean(right.skill?.emoji)) - Number(Boolean(left.skill?.emoji)),
      )
      .slice(0, TILES),
  );
  protected readonly count = computed(() => {
    // Read here, because formatNumber() does not follow a change of the language.
    t("skillGroups.installed");
    return formatNumber(this.entries().length);
  });
  protected readonly names = computed(() =>
    this.entries()
      .slice(0, NAMES)
      .map((entry) => entry.name)
      .join(", "),
  );
}
