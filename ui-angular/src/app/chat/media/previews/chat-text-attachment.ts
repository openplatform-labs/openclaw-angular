import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { formatBytes } from "@ui/lib/agents/display.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MarkdownStyles } from "../../../shared/content-views/markdown-styles";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { AttachmentPreviewSkeleton } from "../attachments/attachment-preview-skeleton";
import { HtmlPreview } from "./html-preview-view";
import { createLinkedFileChoice, createTextPreview } from "./text-preview";

/**
 * Shows a text file: Markdown, CSV and HTML as a preview or as text, everything else as text.
 *
 * Port of ui/src/pages/chat/components/chat-text-attachment.tsx.
 */
@Component({
  selector: "openclaw-chat-text-attachment",
  imports: [
    AttachmentPreviewSkeleton,
    Button,
    CopyButton,
    HtmlPreview,
    IconDirective,
    InlineAlert,
    MarkdownStyles,
    MarkdownView,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./chat-text-attachment.html",
  styleUrls: ["./styles/attachment-preview.css", "./styles/text-attachment.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTextAttachment {
  /** Without the download button, which the phone layout has in its own bar. */
  readonly mobile = input(false, { transform: booleanAttribute });
  /** Shows the literal text, whatever the type is. */
  readonly plainText = input(false, { transform: booleanAttribute });
  /** More buttons for the toolbar. */
  readonly actions = input<TemplateRef<unknown>>();
  readonly embedSandboxMode = input<EmbedSandboxMode>("scripts");
  /** Empty until the address is known. */
  readonly src = input("");
  /** Names the file apart from its ticket, so that a renewed `src` keeps the shown text. */
  readonly sourceIdentity = input("");
  readonly label = input("");
  readonly mimeType = input("");
  readonly sizeBytes = input<number>();
  /** Opens Files, for a link to a file next to this one. Without it such links do nothing. */
  readonly onBrowseFiles = input<() => void>();

  private readonly injector = inject(Injector);
  private readonly browseButton = viewChild<string, ElementRef<HTMLButtonElement>>(
    "browseButton",
    { read: ElementRef },
  );

  protected readonly downloadIcon = iconData.download;
  protected readonly preview = createTextPreview(
    () => ({
      src: this.src(),
      sourceIdentity: this.sourceIdentity(),
      label: this.label(),
      mimeType: this.mimeType(),
      sizeBytes: this.sizeBytes(),
      plainText: this.plainText(),
      embedSandboxMode: this.embedSandboxMode(),
    }),
    { canBrowseFiles: () => Boolean(this.onBrowseFiles()) },
  );
  protected readonly linkedFile = createLinkedFileChoice(() => this.onBrowseFiles() ?? null);
  protected readonly typeLabel = computed(
    () => this.mimeType() || this.label().split(".").at(-1),
  );
  protected readonly size = computed(() => {
    const bytes = this.sizeBytes();
    return bytes === undefined ? undefined : formatBytes(bytes);
  });

  protected linkSelected(event: MouseEvent | KeyboardEvent): void {
    if (this.linkedFile.select(event)) {
      afterNextRender(() => void this.focusBrowseButton(), { injector: this.injector });
    }
  }

  /** The notification draws itself later, and until then a button in it cannot have the focus. */
  private async focusBrowseButton(): Promise<void> {
    const button = this.browseButton()?.nativeElement;
    await button?.closest("cds-callout-notification")?.updateComplete;
    button?.focus();
  }
}
