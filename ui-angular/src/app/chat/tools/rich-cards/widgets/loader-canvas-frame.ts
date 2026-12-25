import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sameScope } from "../../../../core/adapters/owner-context";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { HtmlPreviewError, HtmlPreviewLoading } from "../../../media/previews/html-preview-view";
import { ChatImportBoundary } from "../../cards/chat-import-boundary";

registerEnglishCatalog(registerChatComposerEnglish);

const DEFAULT_HEIGHT = 420;
const preview = lazyComponent(() =>
  import("../../../media/previews/chat-html-preview").then((module) => module.ChatHtmlPreview),
);

export type LoaderCanvasExportSource = { readonly documentHtml: string };

type DocumentState =
  | { readonly phase: "loading" }
  | { readonly phase: "ready"; readonly html: string }
  | { readonly phase: "failed"; readonly message: string };

/**
 * A page that its frame cannot load by itself, because the app around it signs the requests: the
 * page is fetched here and its HTML goes into the frame.
 *
 * Port of ui/src/pages/chat/components/loader-canvas-frame.tsx.
 */
@Component({
  selector: "app-loader-canvas-frame",
  imports: [ChatImportBoundary, HtmlPreviewError, HtmlPreviewLoading],
  template: `
    <div
      class="chat-tool-card__loader-frame"
      [style.height.px]="height()"
      [style.min-height.px]="height() ?? defaultHeight"
    >
      @if (request()) {
        @let state = document();
        @switch (state.phase) {
          @case ("ready") {
            <app-chat-import-boundary [source]="preview" [inputs]="inputs()" [fallback]="loading" />
          }
          @case ("failed") {
            <app-html-preview-error [message]="state.message" (retry)="retry()" />
          }
          @default {
            <app-html-preview-loading />
          }
        }
      }
    </div>
    <ng-template #loading><app-html-preview-loading /></ng-template>
  `,
  styleUrl: "../styles/widget-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoaderCanvasFrame {
  readonly src = input.required<string>();
  readonly title = input.required<string>();
  readonly sandbox = input.required<string>();
  readonly height = input<number>();
  /** A function, because it also runs while this component goes away. */
  readonly onExportSource = input<(source: LoaderCanvasExportSource | undefined) => void>();

  protected readonly defaultHeight = DEFAULT_HEIGHT;
  protected readonly preview = preview;
  private readonly attempt = signal(0);
  protected readonly document = signal<DocumentState>({ phase: "loading" });
  protected readonly request = computed(
    (): { src: string; mode: EmbedSandboxMode } | undefined => {
      const src = this.src();
      return src
        ? {
            src,
            mode: this.sandbox().split(/\s+/u).includes("allow-scripts") ? "scripts" : "strict",
          }
        : undefined;
    },
    { equal: sameScope },
  );
  protected readonly inputs = computed(() => {
    const request = this.request();
    const state = this.document();
    return {
      html: state.phase === "ready" ? state.html : "",
      sourceIdentity: request?.src ?? "",
      title: this.title(),
      embedSandboxMode: request?.mode ?? "strict",
      assetBaseUrl: request?.src,
    };
  });

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      const request = this.request();
      this.document.set({ phase: "loading" });
      if (!request) {
        return;
      }
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      loadDocument(request.src, controller.signal).then(
        (html) => {
          if (!controller.signal.aborted) {
            this.document.set({ phase: "ready", html });
          }
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            this.document.set({ phase: "failed", message: formatUiError(error) });
          }
        },
      );
    });
    effect((onCleanup) => {
      const state = this.document();
      const publish = untracked(this.onExportSource);
      if (state.phase === "ready" && publish) {
        untracked(() => publish({ documentHtml: state.html }));
        onCleanup(() => publish(undefined));
      }
    });
  }

  protected retry(): void {
    this.attempt.update((value) => value + 1);
  }
}

async function loadDocument(src: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(src, { credentials: "same-origin", signal });
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !/^text\/html\b/iu.test(type)) {
    throw new Error(t("chat.attachments.previewUnavailable"));
  }
  return response.text();
}
