import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { takeGraphemes } from "@ui/lib/graphemes.ts";

// The palette of the original (pages/plugins/presentation.tsx). Like the colours of a brand, it
// identifies a plugin and does not follow the theme. White text has a dark shadow on it.
const GRADIENTS = [
  ["#f59e0b", "#ea580c"],
  ["#38bdf8", "#1d4ed8"],
  ["#34d399", "#047857"],
  ["#a855f7", "#6b21a8"],
  ["#f472b6", "#be185d"],
  ["#22d3ee", "#0e7490"],
  ["#fbbf24", "#b45309"],
  ["#818cf8", "#4338ca"],
  ["#4ade80", "#166534"],
  ["#fb7185", "#9f1239"],
] as const;

/** The two colours that stand for a plugin or a channel without a picture. */
export function fallbackGradient(id: string): readonly [string, string] {
  let hash = 0;
  for (const char of id) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return GRADIENTS[hash % GRADIENTS.length] ?? GRADIENTS[0];
}

export function monogram(name: string): string {
  const [first, second] = name.trim().split(/\s+/u).filter(Boolean);
  if (!first) return "";
  const initials = second
    ? `${takeGraphemes(first, 1)}${takeGraphemes(second, 1)}`
    : takeGraphemes(first, 2);
  return initials.toLocaleUpperCase();
}

/** The picture of a channel, or its initials while there is none. Decoration beside the name. */
@Component({
  selector: "app-channel-icon",
  template: `
    @if (picture(); as url) {
      <img alt="" decoding="async" loading="lazy" [src]="url" (error)="picture.set(undefined)" />
    } @else {
      {{ initials() }}
    }
  `,
  host: {
    "aria-hidden": "true",
    "[attr.data-variant]": "variant()",
    "[class.fallback]": "!picture()",
    "[style.--from]": "picture() ? null : gradient()[0]",
    "[style.--to]": "picture() ? null : gradient()[1]",
  },
  styles: `
    :host {
      --size: 44px;

      display: grid;
      flex: none;
      place-items: center;
      width: var(--size);
      height: var(--size);
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-elevated);
    }

    :host([data-variant="picker"]) {
      --size: 24px;

      border-radius: var(--radius-sm);
    }

    :host(.fallback) {
      border-color: transparent;
      background: linear-gradient(135deg, var(--from), var(--to));
      color: var(--media-foreground);
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
      font-weight: 700;
      text-shadow: 0 1px 2px color-mix(in srgb, var(--media-bg) 45%, transparent);
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelIcon {
  readonly channelId = input.required<string>();
  readonly label = input.required<string>();
  readonly variant = input<"tile" | "picker">("tile");
  readonly pictureUrl = input<string>();

  protected readonly picture = linkedSignal(() => this.pictureUrl());
  protected readonly gradient = computed(() => fallbackGradient(this.channelId()));
  protected readonly initials = computed(() => monogram(this.label()));
}
