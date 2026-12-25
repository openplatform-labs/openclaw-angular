import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  resource,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillsFileGetResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../carbon/elements/button";
import { IconDirective } from "../carbon/icon.directive";
import { highlightCodeHtml } from "../content/markdown-code-blocks";
import { CopyButton } from "../ui/copy-button";
import { IconButton } from "../ui/icon-button";
import { iconFor } from "../ui/icons";
import { Spinner } from "../ui/spinner";

registerEnglishCatalog(registerFilePreviewEnglish);

const MAX_PREVIEW_LINES = 400;

/** Reads a skill file from the gateway and shows its first lines. Fills the card in `card`. */
@Component({
  selector: "app-skill-file-card",
  imports: [CdsButton, CopyButton, IconButton, IconDirective, Spinner, TranslatePipe],
  template: `
    @let current = loaded();
    <header class="skill-file-hovercard__header">
      @if (current) {
        <svg class="skill-file-hovercard__icon" [appIcon]="icons.file"></svg>
        <strong>{{ fileName() }}</strong>
        <span class="skill-file-hovercard__name">{{ current.name }}</span>
      } @else {
        <strong>{{ "filePreview.skill.title" | t }}</strong>
      }
      <div class="skill-file-hovercard__actions">
        @if (current) {
          <app-copy-button bare [text]="current.content" [label]="'filePreview.copyFile' | t" />
          <button
            appIconButton
            [size]="28"
            [icon]="icons.open"
            [label]="'filePreview.skill.open' | t"
            [tooltip]="'filePreview.skill.openTooltip' | t"
            (click)="openFile.emit(current)"
          ></button>
        }
        <button
          #closeButton
          appIconButton
          [size]="28"
          [icon]="icons.close"
          [label]="'common.close' | t"
          [tooltip]="false"
          (click)="dismiss.emit()"
        ></button>
      </div>
    </header>
    @if (current) {
      <div
        class="skill-file-hovercard__source"
        role="group"
        tabindex="0"
        [attr.aria-label]="'filePreview.skill.source' | t"
      >
        @for (line of preview(); track $index) {
          <div class="skill-file-hovercard__line">
            <span class="skill-file-hovercard__number" aria-hidden="true">{{ $index + 1 }}</span>
            <code [innerHTML]="line"></code>
          </div>
        }
      </div>
      <footer class="skill-file-hovercard__footer">
        <span class="skill-file-hovercard__path" [attr.title]="current.path"
          ><bdi>{{ current.path }}</bdi></span
        >
        <span>{{ "filePreview.skill.lines" | t: counts() }}</span>
      </footer>
    } @else {
      <div class="skill-file-hovercard__status" role="status">
        @if (file.isLoading()) {
          <app-spinner [size]="16" />
          {{ "filePreview.skill.loading" | t }}
        } @else {
          <svg [appIcon]="icons.warning"></svg>
          <strong>{{ "filePreview.skill.unavailable" | t }}</strong>
          <span>{{ "filePreview.skill.unavailableHint" | t }}</span>
          <cds-button kind="tertiary" size="sm" (click)="retry()">
            {{ "common.retry" | t }}
          </cds-button>
        }
      </div>
    }
  `,
  styles: `
    .skill-file-hovercard {
      padding: 0;
      overflow: hidden;
      font-size: 12px;
    }

    app-skill-file-card {
      display: flex;
      flex-direction: column;
      width: min(478px, calc(100vw - 26px));
      max-height: min(408px, calc(100dvh - 26px));
    }

    .skill-file-hovercard :focus-visible:not([data-cds]) {
      outline-offset: -2px;
    }

    .skill-file-hovercard__header {
      display: flex;
      flex: none;
      gap: 8px;
      align-items: center;
      min-height: 42px;
      padding: 7px 10px 7px 14px;
      border-bottom: 1px solid var(--border);

      > strong {
        font-weight: 600;
      }
    }

    .skill-file-hovercard__icon {
      flex: none;
      width: 15px;
      height: 15px;
      color: var(--muted);
    }

    .skill-file-hovercard__name {
      min-width: 0;
      overflow: hidden;
      color: var(--muted);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .skill-file-hovercard__actions {
      --icon-button-glyph: 15px;
      --icon-button-radius: var(--radius-sm);

      display: flex;
      flex: none;
      gap: 2px;
      align-items: center;
      margin-inline-start: auto;
    }

    .skill-file-hovercard__source {
      --scrollbar-size: var(--scrollbar-size-compact);

      min-height: 0;
      padding: 12px 12px 12px 0;
      overflow: auto;
      overscroll-behavior: contain;
      background: var(--bg);

      .hljs-attr {
        color: var(--hljs-attribute);
      }

      .hljs-string {
        color: var(--hljs-string);
      }

      .hljs-literal,
      .hljs-number {
        color: var(--hljs-number);
      }

      .hljs-section {
        color: var(--hljs-title);
        font-weight: 600;
      }

      .hljs-bullet,
      .hljs-link {
        color: var(--accent-2);
      }
    }

    .skill-file-hovercard__line {
      display: flex;
      align-items: baseline;
      font-family: var(--mono);
      font-size: 11px;
      line-height: 1.7;

      > code {
        min-width: 0;
        padding: 0;
        background: none;
        color: inherit;
        font: inherit;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
      }
    }

    .skill-file-hovercard__number {
      flex: none;
      width: 42px;
      padding-inline-end: 12px;
      color: var(--muted);
      text-align: end;
      user-select: none;
    }

    .skill-file-hovercard__footer {
      display: flex;
      flex: none;
      gap: 16px;
      align-items: center;
      padding: 9px 14px;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-family: var(--mono);
      font-size: 10px;
      white-space: nowrap;
    }

    /* Cut at the start, because the end names the file. */
    .skill-file-hovercard__path {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      direction: rtl;
      text-align: left;
      text-overflow: ellipsis;
    }

    .skill-file-hovercard__status {
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: center;
      justify-content: center;
      min-height: 150px;
      padding: 24px;
      color: var(--muted);
      text-align: center;

      > svg {
        width: 15px;
        height: 15px;
      }
    }
  `,
  // The card around this component and the highlighted code need styles too.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillFileCard {
  readonly card = input.required<HTMLElement>();
  readonly client = input.required<GatewayBrowserClient>();
  readonly path = input.required<string>();
  readonly agentId = input<string>();
  readonly openFile = output<SkillsFileGetResult>();
  readonly dismiss = output();

  protected readonly icons = {
    file: iconFor("fileText"),
    open: iconFor("maximize"),
    close: iconFor("x"),
    warning: iconFor("alertTriangle"),
  };
  private readonly closeButton = viewChild.required<string, ElementRef<HTMLElement>>(
    "closeButton",
    { read: ElementRef },
  );

  protected readonly file = resource({
    params: () => ({ client: this.client(), path: this.path(), agentId: this.agentId() }),
    loader: ({ params: { client, path, agentId }, abortSignal }) =>
      client.request<SkillsFileGetResult>(
        "skills.files.get",
        { agentId, path },
        { signal: abortSignal },
      ),
  });
  protected readonly loaded = computed(() => (this.file.hasValue() ? this.file.value() : null));
  protected readonly fileName = computed(() =>
    this.loaded()?.path.replaceAll("\\", "/").split("/").at(-1),
  );
  private readonly lines = computed(() => {
    const lines = (this.loaded()?.content ?? "").replaceAll("\r\n", "\n").split("\n");
    return lines.at(-1) === "" ? lines.slice(0, -1) : lines;
  });
  /** One line of HTML each, from the highlighter, which escapes the text. Angular checks it. */
  protected readonly preview = computed(() => {
    const lines = this.lines();
    const frontmatterEnd = lines[0] === "---" ? lines.indexOf("---", 1) : -1;
    return lines
      .slice(0, MAX_PREVIEW_LINES)
      .map((line, index) =>
        highlightCodeHtml(line || " ", index <= frontmatterEnd ? "yaml" : "markdown"),
      );
  });
  protected readonly counts = computed(() => ({
    count: String(this.preview().length),
    total: String(this.lines().length),
  }));

  constructor() {
    effect(() => this.card().setAttribute("aria-label", t("filePreview.skill.title")));
  }

  protected retry(): void {
    // The button goes away. Without focus inside, the card would close.
    this.closeButton().nativeElement.focus({ preventScroll: true });
    this.file.reload();
  }
}
