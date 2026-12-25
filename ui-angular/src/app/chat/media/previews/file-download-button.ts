import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { FileReaderDownload } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { IconButton, type IconButtonSize } from "../../../shared/ui/icon-button";
import { createFileDownload } from "./file-download";

registerEnglishCatalog(registerChatComposerEnglish);

/**
 * Saves a file that has to be requested first. An icon button, or with `showLabel` one with a name:
 *
 *     <app-file-download-button [scopeKey]="path" [download]="file.download" />
 *
 * `buttonClass` goes to the button itself. The element around it has no box.
 *
 * Port of ui/src/pages/chat/components/chat-file-download-button.tsx.
 */
@Component({
  selector: "app-file-download-button",
  imports: [Button, IconButton, TranslatePipe],
  template: `
    @if (showLabel()) {
      <button
        appButton
        type="button"
        kind="tertiary"
        size="sm"
        [class]="buttonClass()"
        [icon]="icon"
        [attr.aria-label]="label()"
        [title]="label()"
        [disabled]="disabled() || action.pending()"
        (click)="start($event)"
      >
        {{
          (action.pending() ? "chat.detailPanel.downloading" : "chat.attachments.download") | t
        }}
      </button>
    } @else {
      <button
        appIconButton
        [class]="buttonClass()"
        [icon]="icon"
        [size]="size()"
        [label]="label()"
        [busy]="action.pending()"
        [disabled]="disabled() || action.pending()"
        (click)="start($event)"
      ></button>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileDownloadButton {
  /** Session, connection and file. A download that ends after it changed is not saved. */
  readonly scopeKey = input.required<string>();
  readonly download = input.required<(signal: AbortSignal) => Promise<FileReaderDownload | null>>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly showLabel = input(false, { transform: booleanAttribute });
  readonly size = input<IconButtonSize>(28);
  readonly buttonClass = input("");
  /** Keeps the owner of the file alive. The returned function runs once, when the download ends. */
  readonly onDownloadStart = input<() => () => void>();

  protected readonly icon = iconData.download;
  protected readonly action = createFileDownload({
    scopeKey: this.scopeKey,
    download: (signal) => this.download()(signal),
    disabled: this.disabled,
    onStart: () => this.onDownloadStart()?.() ?? (() => undefined),
  });
  protected readonly label = computed(() =>
    t(this.action.pending() ? "chat.detailPanel.downloading" : "chat.detailPanel.downloadFile"),
  );

  /** The row around the button opens the file. */
  protected start(event: Event): void {
    event.stopPropagation();
    this.action.start();
  }
}
