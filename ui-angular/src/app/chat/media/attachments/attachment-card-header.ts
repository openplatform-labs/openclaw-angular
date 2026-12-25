import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { prepareAttachmentCardHeader } from "@ui/pages/chat/components/chat-attachment-card.ts";
import type { AttachmentFileVisualMode } from "@ui/pages/chat/components/chat-attachment-file-icon.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { AttachmentCardInputs } from "./attachment-card-inputs";
import { AttachmentFileIcon } from "./attachment-file-icon";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMessageMetadataEnglish);

/**
 * The first line of a file card: icon, name, size, and the buttons to download, play and open.
 *
 *     <app-attachment-card-header kind="video" [label]="name" [downloadHref]="href" [onExpand]="open" />
 *
 * Port of AttachmentCardHeader in ui/src/pages/chat/components/chat-attachment-card-solid.tsx.
 */
@Component({
  selector: "app-attachment-card-header",
  imports: [AttachmentFileIcon, IconDirective, NgTemplateOutlet, TranslatePipe],
  templateUrl: "./attachment-card-header.html",
  host: {
    class: "chat-assistant-attachment-card__header",
    "[class.chat-assistant-attachment-card__header--preview]": "view().compactPreview",
  },
  styleUrls: ["./styles/attachment-card.css", "./styles/attachment-card-actions.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentCardHeader extends AttachmentCardInputs {
  readonly visualMode = input<AttachmentFileVisualMode>("large-placeholder");

  /** The link, for the owner that starts the download when its address arrives. */
  readonly downloadLink = viewChild<ElementRef<HTMLAnchorElement>>("downloadLink");
  readonly expandButton = viewChild<ElementRef<HTMLButtonElement>>("expandButton");

  protected readonly icons = iconData;
  protected readonly view = computed(() =>
    prepareAttachmentCardHeader(
      {
        kind: this.kind(),
        label: this.label(),
        mimeType: this.mimeType(),
        sizeBytes: this.sizeBytes(),
        durationMs: this.durationMs(),
        loading: this.loading(),
        expandLabel: this.expandLabel(),
        onExpand: this.onExpand(),
        visualMode: this.visualMode(),
      },
      t,
    ),
  );
}
