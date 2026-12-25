import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import {
  formatSettingsBuildLabel,
  formatSidebarBuildSubtitle,
} from "@ui/components/sidebar-build-chip-format.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { formatDateTimeMs } from "@ui/lib/format.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createTimeout } from "../../core/adapters/timers";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { MenuRow } from "../floating/menu-row.directive";
import type { MenuItem } from "../floating/menu-types";
import { Tooltip } from "../floating/tooltip.directive";
import { iconFor } from "../ui/icons";

const COPY_FEEDBACK_MS = 1_500;
const COMMIT_LENGTH = 12;

@Component({
  selector: "app-build-commit-copy",
  imports: [IconDirective],
  template: `
    <button
      type="button"
      [attr.data-copied]="copied() === undefined ? null : copied() ? '1' : '0'"
      [attr.aria-label]="label()"
      (click)="copy($event)"
    >
      <svg class="idle" [appIcon]="icons.copy"></svg>
      <svg class="done" [appIcon]="icons.check"></svg>
    </button>
  `,
  styles: `
    button {
      display: inline-grid;
      place-items: center;
      width: 20px;
      height: 20px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--muted);

      &:hover,
      &:focus-visible {
        background: var(--bg-hover);
        color: var(--text);
      }

      &[data-copied="0"] {
        color: var(--danger);
      }
    }

    svg {
      grid-area: 1 / 1;
      width: 12px;
      height: 12px;
    }

    .done,
    [data-copied="1"] > .idle {
      opacity: 0;
    }

    [data-copied="1"] > .done {
      opacity: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BuildCommitCopy {
  readonly commit = input.required<string>();

  protected readonly icons = { copy: iconFor("copy"), check: iconFor("check") };
  protected readonly copied = signal<boolean | undefined>(undefined);
  protected readonly label = computed(() => {
    const copied = this.copied();
    return t(
      copied === undefined
        ? "aboutPage.copyCommit"
        : copied
          ? "aboutPage.copiedCommit"
          : "common.copyFailed",
    );
  });
  private readonly destroyRef = inject(DestroyRef);
  private readonly reset = createTimeout(() => this.copied.set(undefined), COPY_FEEDBACK_MS);

  protected async copy(event: Event): Promise<void> {
    const button = event.currentTarget as HTMLButtonElement;
    const copied = await copyToClipboard(this.commit(), () => button.isConnected);
    if (!this.destroyRef.destroyed && button.isConnected) {
      this.copied.set(copied);
      this.reset.schedule();
    }
  }
}

/**
 * The version of this interface as a link to the About page, with a card that names the commit, the
 * build time and the version of the gateway. It shows nothing when the build has no name.
 *
 * In the footer of the settings:
 *
 *     <app-build-label variant="settings" [gatewayVersion]="version()" (navigate)="open('about')" />
 *
 * `identity` is a row of the menu around it, inside a `content` entry, so the menu reports the
 * choice with the id in `menuId`.
 */
@Component({
  selector: "app-build-label",
  imports: [BuildCommitCopy, MenuRow, Tooltip, TranslatePipe],
  template: `
    @if (text(); as text) {
      @if (variant() === "identity") {
        <a
          [appMenuRow]="row()"
          [attr.href]="href()"
          [appTooltip]="details"
          [appTooltipOptions]="tooltip"
        >
          <span class="text">{{ text }}</span>
        </a>
      } @else {
        <a
          [attr.aria-label]="'aboutPage.artifactDetails' | t"
          [attr.href]="href()"
          [appTooltip]="details"
          [appTooltipOptions]="tooltip"
          (click)="open($event)"
        >
          <span class="text">
            @for (part of parts(); track $index) {
              @if (part.symbol) {
                <span class="symbol" [attr.data-symbol]="part.text">
                  <span>{{ part.text }}</span>
                </span>
              } @else {
                <span>{{ part.text }}</span>
              }
            }
          </span>
        </a>
      }
    }

    <ng-template #details>
      <div class="card">
        <strong>{{ summary() ?? ("aboutPage.unavailable" | t) }}</strong>
        <dl>
          <dt>{{ "aboutPage.commit" | t }}</dt>
          <dd class="commit">
            @if (commit(); as commit) {
              <span>{{ commit }}</span>
              <app-build-commit-copy [commit]="commit" />
            } @else {
              <span>{{ "aboutPage.unavailable" | t }}</span>
            }
          </dd>
          <dt>{{ "aboutPage.built" | t }}</dt>
          <dd>{{ builtAt() ?? ("aboutPage.unavailable" | t) }}</dd>
          <dt>{{ "aboutPage.gateway" | t }}</dt>
          <dd>
            @if (gatewayVersion(); as version) {
              <span class="connected" aria-hidden="true"></span>
              <span class="sr-only">{{ "common.connected" | t }}</span>
              {{ version }}
            } @else {
              {{ "aboutPage.unavailable" | t }}
            }
          </dd>
        </dl>
      </div>
    </ng-template>
  `,
  host: { "[attr.data-variant]": "variant()" },
  styles: `
    :host {
      --openclaw-tooltip-max-width: min(340px, calc(100vw - 24px));
      --openclaw-tooltip-open-animation: openclaw-tooltip-hover-card-in 140ms var(--ease-out);
      --openclaw-tooltip-popup-show-duration: 0ms;
      --openclaw-tooltip-popup-hide-duration: 0ms;

      display: flex;
      min-width: 0;

      &:empty {
        display: none;
      }

      &[data-variant="settings"] {
        flex: none;
        max-width: 100%;
        margin-inline-start: auto;
      }
    }

    a {
      display: flex;
      align-items: center;
      min-width: 0;
      overflow: hidden;
      border-radius: var(--radius-sm);
      color: var(--muted);
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
      text-decoration: none;
      white-space: nowrap;

      &:hover,
      &:focus-visible {
        color: var(--text);
      }
    }

    .text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Every sign takes the same width, whatever font the browser has for it. */
    :host([data-variant="settings"]) a {
      font-variant-numeric: tabular-nums;
      letter-spacing: calc(0.6em - 1ch);
    }

    .symbol {
      display: inline-block;
      min-inline-size: 0.6em;
      letter-spacing: normal;

      &::after {
        visibility: hidden;
        font-family: ui-monospace, monospace;
        content: attr(data-symbol);
      }

      > span {
        display: inline-block;
        inline-size: 0;
      }
    }

    .card {
      display: flex;
      flex-direction: column;
      gap: 7px;
      width: max-content;
      max-width: 100%;
      padding: 16px;
      color: var(--text);
      font-size: var(--control-ui-text-sm);
      font-weight: 400;
      line-height: 1.35;
    }

    strong {
      font-weight: 600;
    }

    dl {
      display: grid;
      grid-template-columns: max-content minmax(0, max-content);
      gap: 4px 12px;
      align-items: baseline;
      margin: 0;
    }

    dt {
      color: var(--muted);
    }

    dd {
      display: flex;
      gap: 5px;
      align-items: center;
      min-width: 0;
      margin: 0;
    }

    .commit {
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
    }

    .connected {
      flex: none;
      width: 6px;
      height: 6px;
      border-radius: var(--radius-full);
      background: var(--ok);
    }

    @media (forced-colors: active) {
      .connected {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BuildLabel {
  readonly variant = input.required<"identity" | "settings">();
  readonly gatewayVersion = input<string | null>(null);
  readonly basePath = input("");
  readonly build = input(CONTROL_UI_BUILD_INFO);
  /** The id of the row in its menu. */
  readonly menuId = input("command:about");
  /** A plain click in the `settings` variant. The browser handles the others. */
  readonly navigate = output();

  protected readonly tooltip = { delay: 600, closeDelay: 300 };
  protected readonly text = computed(() =>
    this.variant() === "settings"
      ? formatSettingsBuildLabel(this.build(), this.gatewayVersion())
      : formatSidebarBuildSubtitle(this.build()),
  );
  /** Runs of ASCII, and each other sign by itself. */
  protected readonly parts = computed(() => {
    const parts: { text: string; symbol: boolean }[] = [];
    for (const { segment } of new Intl.Segmenter().segment(this.text() ?? "")) {
      const symbol = segment.length > 1 || segment.charCodeAt(0) >= 128;
      const last = parts.at(-1);
      if (last && !last.symbol && !symbol) {
        last.text += segment;
      } else {
        parts.push({ text: segment, symbol });
      }
    }
    return parts;
  });
  protected readonly href = computed(() => pathForRoute("about", this.basePath()));
  protected readonly row = computed((): MenuItem => ({
    id: this.menuId(),
    label: t("aboutPage.artifactDetails"),
    href: this.href(),
  }));
  protected readonly summary = computed(() => {
    const { version } = this.build();
    return version ? `v${version}` : null;
  });
  protected readonly commit = computed(() => this.build().commit?.slice(0, COMMIT_LENGTH) ?? null);
  protected readonly builtAt = computed(() => {
    const builtAt = Date.parse(this.build().builtAt ?? "");
    return Number.isFinite(builtAt)
      ? `${formatDateTimeMs(builtAt, {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone: "UTC",
        })} UTC`
      : null;
  });

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, () => this.navigate.emit());
  }
}
