import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import type { ChatSourcePreview } from "@ui/lib/chat/source-previews.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { LinkFaviconFetcher } from "@ui/pages/chat/link-favicon-cache.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { IconButton } from "../../../shared/ui/icon-button";
import { createSourceFavicon } from "./source-favicon";

registerEnglishCatalog(registerChatMessageMetadataEnglish);

/** One web page, with what the reply took from it in a popover. */
@Component({
  selector: "app-chat-source-card",
  imports: [IconButton, IconDirective, Popover, PopoverBody, PopoverTrigger, TranslatePipe],
  templateUrl: "./chat-source-card.html",
  styleUrl: "./styles/source-previews.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSourceCard {
  readonly source = input.required<ChatSourcePreview>();
  readonly fetchFavicon = input<LinkFaviconFetcher>();

  protected readonly icons = iconData;
  protected readonly favicon = createSourceFavicon(() => this.source().url, this.fetchFavicon);
}

/**
 * The web pages that a reply is based on, each with an excerpt in a popover.
 *
 * Port of ui/src/pages/chat/components/chat-source-previews.tsx.
 */
@Component({
  selector: "openclaw-chat-sources",
  imports: [ChatSourceCard, TranslatePipe],
  templateUrl: "./chat-source-previews.html",
  styleUrl: "./styles/source-previews.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSourcePreviews {
  readonly sources = input.required<readonly ChatSourcePreview[]>();
  /** Asks the gateway for the icon of a site. The browser never contacts the site itself. */
  readonly fetchFavicon = input<LinkFaviconFetcher>();
}
