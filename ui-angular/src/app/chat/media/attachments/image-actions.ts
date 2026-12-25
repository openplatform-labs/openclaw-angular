import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { copyImageToClipboard } from "@ui/lib/image-clipboard.ts";
import { downloadImageBlob } from "@ui/lib/image-download.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";

registerEnglishCatalog(registerChatMediaEnglish);

/**
 * Copies and downloads the original of a picture: two buttons over the picture, or a menu beside
 * one that is too small or does not show. The frame of a picture loads it on demand.
 *
 * Port of ui/src/pages/chat/components/chat-image-actions.tsx.
 */
@Component({
  selector: "app-chat-image-actions",
  imports: [IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    @if (overlay()) {
      <button
        type="button"
        class="chat-image-action"
        [title]="'chat.imageLightbox.download' | t"
        [attr.aria-label]="'chat.imageLightbox.download' | t"
        [attr.aria-disabled]="disabled() ? 'true' : null"
        (click)="download()"
      >
        <svg [appIcon]="icons.download"></svg>
      </button>
      <button
        type="button"
        class="chat-image-action"
        [title]="'chat.imageLightbox.copy' | t"
        [attr.aria-label]="'chat.imageLightbox.copy' | t"
        [attr.aria-disabled]="disabled() ? 'true' : null"
        (click)="copy()"
      >
        <svg [appIcon]="icons.copy"></svg>
      </button>
    } @else {
      <button
        type="button"
        class="chat-image-action"
        [title]="'chat.imageLightbox.actions' | t"
        [attr.aria-label]="'chat.imageLightbox.actions' | t"
        [attr.aria-disabled]="disabled() ? 'true' : null"
        [appMenuTrigger]="menu"
      >
        <svg [appIcon]="icons.moreHorizontal"></svg>
      </button>
      <app-menu
        #menu
        placement="bottom-end"
        [label]="'chat.imageLightbox.actions' | t"
        [items]="items()"
        [disabled]="disabled()"
      />
    }
  `,
  host: {
    class: "chat-image-actions",
    "[class.chat-image-actions--overlay]": "overlay()",
  },
  styleUrl: "./styles/image-actions.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatImageActions {
  readonly disabled = input(false);
  /** Names the downloaded file. */
  readonly title = input.required<string>();
  readonly readOriginalBlob = input.required<() => Promise<Blob>>();
  readonly overlay = input(false);

  protected readonly icons = iconData;
  protected readonly items = computed((): readonly MenuEntry[] => [
    {
      id: "copy",
      label: t("chat.imageLightbox.copy"),
      icon: iconData.copy,
      onSelect: () => void this.copy(),
    },
    {
      id: "download",
      label: t("chat.imageLightbox.download"),
      icon: iconData.download,
      onSelect: () => void this.download(),
    },
  ]);

  protected async download(): Promise<void> {
    if (this.disabled()) {
      return;
    }
    try {
      downloadImageBlob(await this.readOriginalBlob()(), this.title());
    } catch {
      showToast({ severity: "error", message: t("chat.imageLightbox.downloadFailed") });
    }
  }

  protected async copy(): Promise<void> {
    if (this.disabled()) {
      return;
    }
    try {
      await copyImageToClipboard(this.readOriginalBlob());
      showToast({ severity: "success", message: t("common.copied") });
    } catch {
      showToast({ severity: "error", message: t("chat.imageLightbox.copyFailed") });
    }
  }
}
