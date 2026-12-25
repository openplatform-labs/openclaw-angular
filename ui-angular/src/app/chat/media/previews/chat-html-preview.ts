import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { SessionFileSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createHtmlPreview } from "./html-preview";
import { HtmlPreviewError, HtmlPreviewLoading } from "./html-preview-view";

registerEnglishCatalog(registerFilePreviewEnglish);

/**
 * Shows untrusted HTML in the sandbox host of the gateway. It brings an HTML parser along, so load
 * it on demand: `HtmlPreview` does.
 *
 * Port of the view of ui/src/pages/chat/components/chat-html-preview-element.tsx.
 */
@Component({
  selector: "openclaw-chat-html-preview",
  imports: [HtmlPreviewError, HtmlPreviewLoading, TranslatePipe],
  template: `
    @let view = preview.view();
    @switch (view.kind) {
      @case ("error") {
        <app-html-preview-error
          [message]="view.message"
          [unreachable]="view.unreachable"
          (retry)="preview.retry()"
        />
      }
      @case ("frame") {
        @if (view.frame.cspUnsupported) {
          <div class="file-view__save-notice" role="status">
            {{ "chat.detailPanel.cspPreviewUnsupported" | t }}
          </div>
        }
        @if (view.frame.omittedAssets(); as count) {
          <div class="file-view__save-notice" role="status">
            {{ "chat.detailPanel.assetsUnavailable" | t: { count: "" + count } }}
          </div>
        }
        <div class="chat-html-preview__viewport">
          @if (!view.frame.rendered()) {
            <app-html-preview-loading overlay />
          }
          <div #surface class="chat-html-preview__surface"></div>
        </div>
      }
      @default {
        <app-html-preview-loading />
      }
    }
  `,
  styleUrl: "./styles/html-preview.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatHtmlPreview {
  readonly html = input.required<string>();
  /** Identifies the file, so that equal HTML of another file is loaded again. */
  readonly sourceIdentity = input.required<string>();
  readonly title = input.required<string>();
  readonly embedSandboxMode = input<EmbedSandboxMode>("scripts");
  /** Reads linked files through this session. */
  readonly sessionFileSource = input<SessionFileSource>();
  /** Reads linked files next to this document of the gateway. */
  readonly assetBaseUrl = input<string>();

  /** Stays empty in the template: the preview puts its frame there. */
  private readonly surface = viewChild<ElementRef<HTMLElement>>("surface");
  protected readonly preview = createHtmlPreview(
    () => ({
      html: this.html(),
      sourceIdentity: this.sourceIdentity(),
      title: this.title(),
      embedSandboxMode: this.embedSandboxMode(),
      sessionFileSource: this.sessionFileSource(),
      assetBaseUrl: this.assetBaseUrl(),
    }),
    () => this.surface()?.nativeElement,
  );
}
