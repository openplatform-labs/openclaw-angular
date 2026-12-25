import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import {
  isInternalCanvasEntryUrl,
  resolveCanvasIframeUrl,
} from "@ui/lib/chat/canvas-embed-policy.ts";
import { getCanvasWidgetFrameConnectionGeneration } from "@ui/lib/chat/canvas-widget-frame-generation.ts";
import { isLoaderUncarriedFrame } from "@ui/lib/chat/loader-frame.ts";
import type { CanvasToolPreview } from "@ui/lib/chat/tool-cards.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  isManagedCanvasDocumentPreview,
  widgetPreviewHeight,
  widgetPreviewLayoutKey,
} from "@ui/pages/chat/components/widget-preview-layout.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { LazyMcpAppView } from "../../../../shared/mcp-app";
import { TranscriptRowContext } from "../../../transcript/engine/transcript-row-context";
import { ChatImportBoundary } from "../../cards/chat-import-boundary";
import type { CanvasWidgetElement } from "./canvas/canvas-widget-view";
import { CanvasPreviewFrame, type PreviewFrameParams } from "./canvas-preview-frame";
import type { LoaderCanvasExportSource } from "./loader-canvas-frame";
import type { WidgetCardOptions } from "./widget-card-types";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerMcpAppEnglish);

const loaderFrame = lazyComponent(() =>
  import("./loader-canvas-frame").then((module) => module.LoaderCanvasFrame),
);
const canvasWidget = lazyComponent(() =>
  import("./canvas/canvas-widget-mount").then((module) => module.CanvasWidgetMount),
);

export type WidgetExportSource =
  HTMLIFrameElement | CanvasWidgetElement | LoaderCanvasExportSource | undefined;

/**
 * The document of a widget card: a canvas widget, a running MCP app, a page that is fetched, or a
 * page in a frame.
 */
@Component({
  selector: "app-widget-content",
  imports: [CanvasPreviewFrame, ChatImportBoundary, LazyMcpAppView],
  template: `
    @switch (view().kind) {
      @case ("withheld") {
        <div [style.min-height.px]="height()"></div>
      }
      @case ("app") {
        <app-lazy-mcp-app-view [view]="appInputs()">
          <div [style.min-height.px]="height()"></div>
        </app-lazy-mcp-app-view>
      }
      @case ("widget") {
        <app-chat-import-boundary
          [source]="canvasWidget"
          [inputs]="widgetInputs()"
          [fallback]="reserved"
        />
      }
      @case ("loader") {
        <app-chat-import-boundary
          [source]="loaderFrame"
          [inputs]="loaderInputs()"
          [fallback]="reserved"
        />
      }
      @case ("frame") {
        <app-canvas-preview-frame [params]="frameParams()" [onFrame]="onExportSource()" />
      }
    }
    <ng-template #reserved><div [style.min-height.px]="height()"></div></ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetContent {
  readonly preview = input.required<CanvasToolPreview>();
  readonly sandbox = input.required<string>();
  readonly options = input<WidgetCardOptions>();
  /** A function, because it also runs while the document goes away. */
  readonly onExportSource = input.required<(source: WidgetExportSource) => void>();

  protected readonly loaderFrame = loaderFrame;
  protected readonly canvasWidget = canvasWidget;
  private readonly row = inject(TranscriptRowContext, { optional: true });
  private readonly gateway = inject(APPLICATION_CONTEXT, { optional: true })?.gateway;
  /** The generation changes with the connection, and nothing else announces it. */
  private readonly snapshot = subscribableSignal(
    () => this.gateway,
    (gateway) => gateway.snapshot,
  );

  private readonly inputPreview = computed(() => {
    const preview = this.preview();
    return preview.render === "input" ? preview.input : undefined;
  });
  protected readonly height = computed(() =>
    widgetPreviewHeight(this.preview(), this.options()?.widgetLayout),
  );
  private readonly title = computed(
    () => this.preview().title?.trim() || t("chat.toolCards.canvas"),
  );
  private readonly src = computed(() =>
    resolveCanvasIframeUrl(
      this.preview().url,
      this.options()?.canvasPluginSurfaceUrl,
      this.options()?.allowExternalEmbedUrls ?? false,
    ),
  );
  protected readonly view = computed(
    (): { kind: "withheld" | "app" | "widget" | "loader" | "frame" } => {
      const preview = this.preview();
      if (this.options()?.mediaReadAllowed === false) {
        return { kind: "withheld" };
      }
      if (preview.mcpApp) {
        return { kind: "app" };
      }
      if (
        this.inputPreview() ||
        (preview.sandbox !== "strict" && isManagedCanvasDocumentPreview(preview))
      ) {
        return { kind: "widget" };
      }
      return { kind: isLoaderUncarriedFrame(this.src(), this.sandbox()) ? "loader" : "frame" };
    },
  );
  private readonly writeHeight = (height: number | null, settled?: boolean): number | undefined =>
    this.options()?.widgetLayout?.write(
      widgetPreviewLayoutKey(this.preview()),
      height,
      this.row?.key(),
      settled,
    );
  protected readonly appInputs = computed(() => ({
    sessionKey: this.options()?.sessionKey ?? "",
    viewId: this.preview().mcpApp?.viewId ?? "",
    height: this.height(),
    onHeightChange: this.writeHeight,
    title: this.preview().title?.trim() || t("mcpApp.title"),
  }));
  protected readonly widgetInputs = computed(() => {
    this.snapshot();
    const preview = this.preview();
    const inputPreview = this.inputPreview();
    return {
      docId: preview.viewId?.trim() ?? "",
      sessionKey: this.options()?.sessionKey ?? "",
      messageTimestamp: this.options()?.messageTimestamp,
      title: this.title(),
      preferredHeight: this.height(),
      onHeightChange: this.writeHeight,
      inputPreview,
      inputViewId: preview.render === "url" ? preview.inputViewId : undefined,
      allowScripts: !inputPreview && this.sandbox().includes("allow-scripts"),
      connectionGeneration: getCanvasWidgetFrameConnectionGeneration(),
      onElement: this.onExportSource(),
    };
  });
  protected readonly loaderInputs = computed(() => ({
    src: this.src() ?? "",
    title: this.title(),
    sandbox: this.sandbox(),
    height: this.height(),
    onExportSource: this.onExportSource(),
  }));
  protected readonly frameParams = computed((): PreviewFrameParams => {
    const preview = this.preview();
    return {
      title: this.title(),
      src: this.src(),
      frameKey: preview.url?.trim() || preview.viewId?.trim(),
      height: this.height(),
      onHeightChange: this.writeHeight,
      sandbox: this.sandbox(),
      promptCapable: isInternalCanvasEntryUrl(preview.url),
    };
  });
}
