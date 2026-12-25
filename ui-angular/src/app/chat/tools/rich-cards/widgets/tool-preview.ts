import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import type {
  CanvasToolPreview,
  ToolPreview as ToolPreviewModel,
} from "@ui/lib/chat/tool-cards.ts";
import { parseYouTubeVideoUrl } from "@ui/lib/chat/youtube-video.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { iconFor } from "../../../../shared/ui/icons";
import { ChatImportBoundary } from "../../cards/chat-import-boundary";
import { RawOutputToggle } from "../../cards/tool-content";
import { CanvasPreviewCard } from "./canvas-preview-card";
import type { WidgetCardOptions } from "./widget-card-types";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type ToolPreviewSurface = "chat_tool" | "chat_message";

const videoCard = lazyComponent(() =>
  import("../../../media/players/youtube-video-card").then((module) => module.YouTubeVideoCard),
);

/** A page or a video that the assistant shows in its message. Draws nothing on other surfaces. */
@Component({
  selector: "app-tool-preview",
  imports: [CanvasPreviewCard, ChatImportBoundary, IconDirective, TranslatePipe],
  templateUrl: "./tool-preview.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolPreview {
  readonly preview = input.required<ToolPreviewModel | undefined>();
  readonly surface = input.required<ToolPreviewSurface>();
  readonly options = input<WidgetCardOptions>();

  protected readonly external = iconFor("externalLink");
  protected readonly videoCard = videoCard;
  protected readonly canvas = computed((): CanvasToolPreview | undefined => {
    const preview = this.preview();
    return preview?.kind === "canvas" &&
      this.surface() === "chat_message" &&
      preview.surface === "assistant_message"
      ? preview
      : undefined;
  });
  protected readonly video = computed(() => {
    const canvas = this.canvas();
    return canvas && !canvas.mcpApp && this.options()?.mediaReadAllowed !== false
      ? parseYouTubeVideoUrl(canvas.url)
      : undefined;
  });
  /** Another video or another session gets another card. */
  protected readonly videoKey = computed(
    () => `${this.options()?.sessionKey ?? ""}\0${this.video()?.watchUrl}`,
  );
  protected readonly videoInputs = computed(() => ({
    video: this.video(),
    videoTitle: this.canvas()?.title ?? "",
    enabled: this.options()?.embedSandboxMode !== "strict" && this.canvas()?.sandbox !== "strict",
  }));
}

/** `ToolPreview` with the raw result below it, which the menu of the widget opens. */
@Component({
  selector: "app-assistant-view-preview",
  imports: [RawOutputToggle, ToolPreview],
  template: `
    <app-tool-preview [preview]="preview()" [surface]="surface()" [options]="previewOptions()" />
    @if (options()?.rawText; as text) {
      <div class="chat-tool-card__widget-raw">
        <openclaw-chat-tool-raw [text]="text" />
      </div>
    }
  `,
  styleUrl: "../styles/widget-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantViewPreview {
  readonly preview = input.required<ToolPreviewModel | undefined>();
  readonly surface = input.required<ToolPreviewSurface>();
  readonly options = input<WidgetCardOptions>();

  private readonly raw = viewChild(RawOutputToggle);
  protected readonly previewOptions = computed((): WidgetCardOptions => ({
    ...this.options(),
    toggleRawDetails: () => this.raw()?.toggle() ?? false,
  }));
}
