import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatToolWidgetsEnglish } from "@ui/i18n/locales/en-chat-tool-widgets.ts";
import { canvasWidgetNameForDocument, mcpAppWidgetNameForViewId } from "@ui/lib/board/provider.ts";
import { isInternalCanvasEntryUrl, resolveEmbedSandbox } from "@ui/lib/chat/canvas-embed-policy.ts";
import type { CanvasToolPreview } from "@ui/lib/chat/tool-cards.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { exportWidget } from "@ui/pages/chat/components/widget-export.ts";
import { isManagedCanvasDocumentPreview } from "@ui/pages/chat/components/widget-preview-layout.ts";
import { sameScope } from "../../../../core/adapters/owner-context";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { ToastService } from "../../../../core/toasts/toast.service";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";
import { createWidgetActionsPlacement } from "./widget-actions-placement";
import type { CanvasWidgetElement } from "./canvas/canvas-widget-view";
import { WidgetCardMenu, type WidgetAction, type WidgetRawDetailsLabel } from "./widget-card-menu";
import type { WidgetCardOptions } from "./widget-card-types";
import { createWidgetCommentInteraction } from "./widget-comment-interaction";
import { WidgetContent, type WidgetExportSource } from "./widget-content";
import { WidgetPinButton, type WidgetPinTarget } from "./widget-pin-button";

registerEnglishCatalog(registerChatToolWidgetsEnglish);

/**
 * A page that the assistant shows in its message, with what the person can do with it: comment on
 * a part of it, pin it to the dashboard, export it as a picture and read the raw result.
 *
 * Port of CanvasPreview in ui/src/pages/chat/components/widget-card-view.tsx.
 */
@Component({
  selector: "app-canvas-preview-card",
  imports: [IconButton, TranslatePipe, WidgetCardMenu, WidgetContent, WidgetPinButton],
  templateUrl: "./canvas-preview-card.html",
  styleUrl: "../styles/widget-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CanvasPreviewCard {
  readonly preview = input.required<CanvasToolPreview>();
  readonly surface = input.required<string>();
  readonly options = input<WidgetCardOptions>();

  private readonly toasts = inject(ToastService);
  private readonly card = viewChild<ElementRef<HTMLElement>>("card");
  private readonly panel = viewChild<ElementRef<HTMLElement>>("panel");
  private readonly pen = viewChild("pen", { read: ElementRef<HTMLButtonElement> });
  private readonly exportSource = signal<WidgetExportSource>(undefined);

  protected readonly penIcon = iconFor("penLine");
  protected readonly contentKind = computed(() => {
    const preview = this.preview();
    return preview.render === "input" ? "widget-input" : preview.mcpApp ? "mcp-app" : "canvas-html";
  });
  protected readonly sandbox = computed(() =>
    resolveEmbedSandbox(this.options()?.embedSandboxMode ?? "scripts", this.preview().sandbox),
  );
  /** A document of the gateway that may run its scripts. */
  private readonly isWidget = computed(() => {
    const preview = this.preview();
    return (
      !preview.mcpApp &&
      this.sandbox().includes("allow-scripts") &&
      isManagedCanvasDocumentPreview(preview)
    );
  });
  private readonly finished = computed(() => this.preview().render !== "input");
  private readonly mediaAllowed = computed(() => this.options()?.mediaReadAllowed !== false);
  protected readonly canAnnotate = computed(() => this.finished() && this.isWidget());
  protected readonly canExportImage = computed(() => {
    const preview = this.preview();
    return !preview.mcpApp && isInternalCanvasEntryUrl(preview.url);
  });
  protected readonly hasRawDetails = computed(() => Boolean(this.options()?.rawText));
  protected readonly hasMenu = computed(() => this.canExportImage() || this.hasRawDetails());
  private readonly pinTarget = computed(
    (): WidgetPinTarget | undefined => {
      const board = this.options()?.boardProvider;
      if (!board || !this.finished()) {
        return undefined;
      }
      const { mcpApp, boardWidgetName, viewId: documentId } = this.preview();
      if (mcpApp) {
        const viewId = mcpApp.viewId.trim();
        return board.canPinMcpApps && viewId
          ? { board, name: mcpAppWidgetNameForViewId(viewId), viewId, mcpApp: true }
          : undefined;
      }
      const viewId = documentId?.trim();
      return board.canPinWidgets && this.isWidget() && viewId
        ? {
            board,
            name: boardWidgetName || canvasWidgetNameForDocument(viewId),
            viewId,
            mcpApp: false,
          }
        : undefined;
    },
    { equal: sameScope },
  );
  /** At most one. A list, so that another target gets a new button. */
  protected readonly pinTargets = computed(() => {
    const target = this.pinTarget();
    return target ? [target] : [];
  });
  protected readonly hasActions = computed(
    () =>
      this.finished() &&
      this.mediaAllowed() &&
      Boolean(this.canAnnotate() || this.pinTarget() || this.hasMenu()),
  );
  protected readonly annotationSource = computed((): CanvasWidgetElement | undefined => {
    const source = this.exportSource();
    return source && "startInspection" in source ? source : undefined;
  });
  protected readonly annotation = createWidgetCommentInteraction({
    enabled: () => this.mediaAllowed() && this.canAnnotate(),
    source: this.annotationSource,
    title: () => this.preview().title?.trim() || t("chat.toolCards.canvas"),
    panel: () => this.panel()?.nativeElement,
    pen: () => this.pen()?.nativeElement,
  });

  constructor() {
    createWidgetActionsPlacement(() => this.card()?.nativeElement, this.hasActions);
  }

  protected readonly setExportSource = (source: WidgetExportSource): void => {
    if (!source) {
      this.annotation.reset();
    }
    this.exportSource.set(source);
  };

  protected readonly runAction = (action: WidgetAction): WidgetRawDetailsLabel | void => {
    if (action === "raw-details") {
      return this.options()?.toggleRawDetails?.()
        ? "chat.toolCards.hideRawDetails"
        : "chat.toolCards.showRawDetails";
    }
    void this.export(action);
  };

  private async export(action: "copy" | "download"): Promise<void> {
    const source = untracked(this.exportSource);
    const frame =
      source instanceof HTMLIFrameElement
        ? source
        : source && "previewFrame" in source
          ? source.previewFrame
          : undefined;
    const documentHtml = source && "documentHtml" in source ? source.documentHtml : undefined;
    if (!frame && documentHtml === undefined) {
      this.fail("chat.toolCards.widgetExportFailed");
      return;
    }
    try {
      const result = await exportWidget(action, frame, untracked(this.preview).title, {
        documentHtml,
      });
      if (result === "rerender-required") {
        this.fail("chat.toolCards.widgetExportRerender");
      } else if (result === "html") {
        this.toasts.show({
          severity: undefined,
          message: t("chat.toolCards.widgetExportHtmlFallback"),
        });
      } else if (action === "copy") {
        this.toasts.show({ severity: "success", message: t("common.copied") });
      }
    } catch {
      this.fail("chat.toolCards.widgetExportFailed");
    }
  }

  private fail(key: string): void {
    this.toasts.show({ severity: "error", message: t(key) });
  }
}
