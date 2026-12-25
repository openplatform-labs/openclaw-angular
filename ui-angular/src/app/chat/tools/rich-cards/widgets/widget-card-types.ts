import type { BoardProvider } from "@ui/lib/board/provider.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import type { ChatWidgetLayout } from "@ui/pages/chat/session-message-cache.ts";

/** What a transcript knows about the widgets in it. Without `mediaReadAllowed` it is allowed. */
export type WidgetCardOptions = {
  /** The unformatted result of the tool, for "Raw details". */
  readonly rawText?: string | null;
  /** Opens or closes the raw details and says whether they are open now. */
  readonly toggleRawDetails?: () => boolean;
  readonly canvasPluginSurfaceUrl?: string | null;
  readonly mediaReadAllowed?: boolean;
  readonly embedSandboxMode?: EmbedSandboxMode;
  readonly allowExternalEmbedUrls?: boolean;
  readonly sessionKey?: string;
  readonly messageTimestamp?: number;
  /** The dashboard that a widget can go to. */
  readonly boardProvider?: BoardProvider;
  /** Remembers the heights, so that the transcript does not jump when it is built again. */
  readonly widgetLayout?: ChatWidgetLayout;
};
