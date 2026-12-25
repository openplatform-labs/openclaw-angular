import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { Spinner } from "../ui/spinner";

export type PanelSkeletonVariant =
  | "board"
  | "browser"
  | "browser-viewport"
  | "chat"
  | "desktop"
  | "discussion"
  | "document"
  | "file-list"
  | "files"
  | "review"
  | "terminal";

type Line = "short" | "medium" | "long";

const LINES = {
  bubbles: [
    ["long", "medium"],
    ["long", "short"],
  ],
  code: ["long", "long", "medium", "long", "short"],
  discussion: ["medium", "long", "long", "short"],
  files: ["long", "medium", "long", "medium", "long"],
  terminal: ["medium", "long", "short", "long"],
} as const satisfies Record<string, readonly (Line | readonly Line[])[]>;

const WIDGETS: readonly { columns: number; rows: number; lines: readonly Line[] }[] = [
  { columns: 6, rows: 4, lines: ["long", "medium", "short"] },
  { columns: 6, rows: 4, lines: ["medium", "long"] },
  { columns: 4, rows: 3, lines: ["medium", "short"] },
  { columns: 8, rows: 3, lines: ["long", "medium", "long"] },
];

/**
 * The outline of a panel while its content loads, announced by its label:
 *
 *     <app-panel-loading-skeleton variant="terminal" overlay [label]="'terminal.connecting' | t" />
 *
 * `--panel-loading-grace` on an element around it is how long the outline waits before it appears.
 */
@Component({
  selector: "app-panel-loading-skeleton",
  imports: [NgTemplateOutlet, Spinner],
  template: `
    <div class="content">
      @switch (variant()) {
        @case ("board") {
          <div class="tabs">
            <div class="skeleton tab"></div>
            <div class="skeleton tab"></div>
          </div>
          <div class="board">
            @for (widget of widgets; track $index) {
              <div
                class="widget"
                [style.--columns]="widget.columns"
                [style.grid-row]="'span ' + widget.rows"
              >
                <div class="bar">
                  <div class="skeleton icon"></div>
                  <div class="skeleton line short"></div>
                </div>
                <div class="body">
                  @for (line of widget.lines; track $index) {
                    <div class="skeleton line" [class]="line"></div>
                  }
                </div>
              </div>
            }
          </div>
        }
        @case ("browser") {
          <div class="toolbar">
            <div class="skeleton button"></div>
            <div class="skeleton button"></div>
            <div class="skeleton address"></div>
          </div>
          <div class="skeleton viewport"></div>
        }
        @case ("browser-viewport") {
          <div class="skeleton viewport"></div>
        }
        @case ("chat") {
          <div class="stack">
            @for (bubble of lines.bubbles; track $index) {
              <div class="bubble">
                <div class="copy">
                  @for (line of bubble; track $index) {
                    <div class="skeleton line" [class]="line"></div>
                  }
                </div>
              </div>
              @if ($first) {
                <div class="bubble user">
                  <div class="copy"><div class="skeleton line medium"></div></div>
                </div>
              }
            }
          </div>
        }
        @case ("desktop") {
          <div class="connecting">
            <app-spinner [size]="24" />
            <span>{{ label() }}</span>
          </div>
        }
        @case ("discussion") {
          <div class="frame stack">
            @for (line of lines.discussion; track $index) {
              <div class="skeleton line" [class]="line"></div>
            }
          </div>
        }
        @case ("document") {
          <div class="skeleton heading medium"></div>
          <ng-container [ngTemplateOutlet]="code" />
        }
        @case ("file-list") {
          <ng-container [ngTemplateOutlet]="files" />
        }
        @case ("review") {
          <div class="summary">
            <div class="skeleton pill"></div>
            <div class="skeleton pill"></div>
          </div>
          <div class="skeleton heading"></div>
          <ng-container [ngTemplateOutlet]="code" />
        }
        @case ("terminal") {
          <div class="toolbar">
            <div class="skeleton pill"></div>
            <div class="skeleton pill"></div>
          </div>
          <div class="terminal">
            @for (line of lines.terminal; track $index) {
              <div class="skeleton line" [class]="line"></div>
            }
          </div>
        }
        @default {
          <div class="toolbar">
            <div class="skeleton address"></div>
            <div class="skeleton button"></div>
          </div>
          <ng-container [ngTemplateOutlet]="files" />
        }
      }
    </div>

    <ng-template #files>
      <div class="stack">
        @for (line of lines.files; track $index) {
          <div class="row">
            <div class="skeleton icon"></div>
            <div class="copy">
              <div class="skeleton line" [class]="line"></div>
              <div class="skeleton meta"></div>
            </div>
          </div>
        }
      </div>
    </ng-template>
    <ng-template #code>
      <div class="code stack">
        @for (line of lines.code; track $index) {
          <div class="skeleton line" [class]="line"></div>
        }
      </div>
    </ng-template>
  `,
  host: {
    role: "status",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
    "[attr.data-panel-skeleton]": "variant()",
    "[class.compact]": "compact()",
    "[class.overlay]": "overlay()",
  },
  styles: `
    :host {
      --skeleton-base: var(--skeleton-base-raised);

      display: block;
      width: 100%;
      min-height: 100%;
      padding: 14px;
      color: var(--muted);
    }

    :host(.compact) {
      min-height: 0;
      padding: 8px;
    }

    /* Content below stays visible as a shadow, and usable. */
    :host(.overlay) {
      position: absolute;
      z-index: 2;
      inset: 0;
      min-height: 0;
      overflow: hidden;
      background: color-mix(in srgb, var(--bg) 92%, transparent);
      pointer-events: none;
    }

    :host([data-panel-skeleton="desktop"]) {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      min-height: 0;
    }

    .content {
      display: contents;
      animation: panel-skeleton-grace 0s var(--panel-loading-grace, 0s) backwards;
    }

    @keyframes panel-skeleton-grace {
      from {
        visibility: hidden;
      }
    }

    .connecting {
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: center;
      font-size: calc(13px * var(--control-ui-text-scale, 1));
      text-align: center;
    }

    app-spinner {
      color: var(--accent);
      mask: var(--spinner-mask-large);
    }

    .stack,
    .copy,
    .terminal,
    .body {
      display: grid;
      gap: 12px;
    }

    .line {
      height: 10px;
    }

    .short {
      width: 36%;
    }

    .medium {
      width: 62%;
    }

    .long {
      width: 88%;
    }

    .row,
    .toolbar,
    .summary {
      display: flex;
      gap: 10px;
      align-items: center;
    }

    .toolbar {
      margin-bottom: 14px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }

    .icon {
      flex: none;
      width: 18px;
      height: 18px;
      border-radius: 5px;
    }

    .copy {
      flex: 1;
      gap: 6px;
    }

    .meta {
      width: 28%;
      height: 7px;
    }

    .viewport,
    .terminal {
      min-height: 220px;
      border-radius: 8px;
    }

    .address {
      flex: 1;
      height: 28px;
      border-radius: 7px;
    }

    .button {
      flex: none;
      width: 28px;
      height: 28px;
    }

    .summary {
      margin-bottom: 16px;
    }

    .pill {
      width: 64px;
      height: 24px;
      border-radius: var(--radius-full);
    }

    .heading {
      height: 30px;
      margin-bottom: 14px;
    }

    .code .line {
      height: 9px;
      border-radius: 3px;
    }

    .terminal {
      gap: 11px;
      align-content: start;
      padding: 12px;
      background: color-mix(in srgb, var(--bg) 76%, transparent);
    }

    .bubble {
      display: flex;
      align-items: flex-start;
      width: 82%;
      min-height: 58px;
      padding: 12px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--bg-muted) 76%, transparent);

      &.user {
        width: 58%;
        margin-inline-start: auto;
      }
    }

    .frame {
      align-content: start;
      min-height: 280px;
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: 8px;
    }

    :host(.compact) :is(.viewport, .terminal, .frame) {
      min-height: 72px;
    }

    .tabs {
      display: flex;
      gap: 14px;
      align-items: center;
      min-height: 38px;
      margin-bottom: 12px;
      padding: 0 13px;
      border-bottom: 1px solid var(--border);
    }

    .tab {
      width: 64px;
      height: 10px;
      border-radius: 5px;
    }

    .board {
      container-type: inline-size;
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      grid-auto-rows: 56px;
      gap: 12px;
    }

    .widget {
      display: grid;
      grid-column: span var(--columns);
      grid-template-rows: 38px minmax(0, 1fr);
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: 12px;
    }

    @container (max-width: 560px) {
      .widget {
        grid-column: 1 / -1;
      }
    }

    .bar {
      display: flex;
      gap: 7px;
      align-items: center;
      padding: 0 12px;
      border-bottom: 1px solid var(--border);
    }

    .body {
      gap: 10px;
      align-content: start;
      padding: 12px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelLoadingSkeleton {
  readonly variant = input<PanelSkeletonVariant>("files");
  /** What is loading, for assistive technology. The variant "desktop" also shows it. */
  readonly label = input.required<string>();
  readonly compact = input(false, { transform: flag });
  /** Lies over the content that is there already. */
  readonly overlay = input(false, { transform: flag });

  protected readonly lines = LINES;
  protected readonly widgets = WIDGETS;
}
