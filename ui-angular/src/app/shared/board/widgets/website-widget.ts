import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import { parseBoardWebsite } from "@openclaw-src/boards/board-website.ts";
import { resolveGatewayHttpOrigin } from "@ui/components/sandbox-host.ts";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { registerBoardWebsiteEnglish } from "@ui/i18n/locales/en-board-website.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor } from "../../ui/icons";
import { injectBoardApplication } from "../application";
import { BoardWidgetError } from "../cell/widget-error";

registerEnglishCatalog(registerBoardDocumentEnglish);
registerEnglishCatalog(registerBoardWebsiteEnglish);

type Website = { readonly url?: URL; readonly sameHost?: boolean; readonly error?: unknown };

/**
 * The widget `session:website`: another website in a frame. A page of the host that this application
 * or its gateway comes from is refused: with `allow-same-origin` it could reach into this one.
 *
 * Port of ui/src/lib/board/widgets/website.tsx.
 */
@Component({
  selector: "openclaw-website-widget",
  imports: [BoardWidgetError, IconDirective, TranslatePipe],
  template: `
    @if (activated()) {
      @let shown = content();
      @if (shown.url; as url) {
        <div class="board-website">
          @if (shown.sameHost) {
            <p class="board-website__notice" role="alert">
              {{ "board.widget.websiteSameOrigin" | t }}
            </p>
          } @else {
            <iframe
              class="board-website__frame"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              referrerpolicy="no-referrer"
              [title]="widget()?.title || ('board.widget.kindWebsite' | t)"
              [src]="src()"
            ></iframe>
          }
          <div class="board-website__footer">
            <span class="board-website__origin">{{ url.host }}</span>
            <a
              target="_blank"
              rel="noopener noreferrer"
              [attr.title]="'board.widget.websiteEmbedHint' | t"
              [href]="url.href"
            >
              {{ "board.widget.websiteOpen" | t }}
              <svg aria-hidden="true" [appIcon]="externalLink"></svg>
            </a>
          </div>
        </div>
      } @else {
        <app-board-widget-error [error]="shown.error" />
      }
    }
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      min-height: 0;
    }

    .board-website {
      display: grid;
      grid-template-rows: minmax(0, 1fr) auto;
      height: 100%;
      min-height: 0;
    }

    iframe {
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
      background: var(--board-surface);
    }

    .board-website__footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-width: 0;
      padding: 6px 12px;
      border-top: 1px solid var(--border);
      background: var(--panel);
      color: var(--muted);
      font-size: calc(11px * var(--control-ui-text-scale));
    }

    a {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      gap: 5px;
      color: var(--text);
    }

    svg {
      width: 12px;
      height: 12px;
    }

    .board-website__origin {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .board-website__notice {
      display: grid;
      align-content: center;
      margin: 0;
      padding: 20px;
      color: var(--muted);
      text-align: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebsiteWidget {
  readonly widget = input<BoardWidget>();
  readonly active = input(true);

  private readonly application = injectBoardApplication();
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly externalLink = iconFor("externalLink");
  /** A website that was opened once keeps running while another tab is shown. */
  protected readonly activated = linkedSignal<boolean, boolean>({
    source: this.active,
    computation: (active, previous) => active || (previous?.value ?? false),
  });
  protected readonly content = computed((): Website => {
    // Another gateway may have another host.
    this.application.gateway();
    try {
      const url = new URL(parseBoardWebsite(this.widget()?.props).url);
      const gatewayOrigin = resolveGatewayHttpOrigin(
        this.application.context?.gateway.connection.gatewayUrl ?? "",
        window.location.origin,
      );
      return {
        url,
        sameHost:
          url.hostname === window.location.hostname ||
          url.hostname === new URL(gatewayOrigin).hostname,
      };
    } catch (error) {
      return { error };
    }
  });
  private readonly href = computed(() => {
    const { sameHost, url } = this.content();
    return url && !sameHost ? url.href : undefined;
  });
  protected readonly src = computed(() => {
    const href = this.href();
    // SAFETY: parseBoardWebsite accepts only https, the host is not ours, and the frame is
    // sandboxed.
    return href === undefined ? null : this.sanitizer.bypassSecurityTrustResourceUrl(href);
  });
}
