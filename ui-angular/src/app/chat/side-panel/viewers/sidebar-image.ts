import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  FilePreviewSource,
  FileReaderDownload,
  ImageSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { FileDownloadButton } from "../../media/previews";
import { useSessionPanelRailStyles } from "../files/side-file-styles";
import { DETAIL_PANEL } from "./detail-context";
import { DesktopFileNavigation } from "./desktop-file-navigation";
import { FileActionButton } from "./file-action-button";
import { FileActionMenu, FileSessionMenu } from "./file-action-menu";
import { imageCopyActions, type FileAction } from "./file-actions";
import { createImageView } from "./image-view";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatMediaEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

/** An image file on the desktop, with its own bar. Source: SidebarImage in chat-sidebar-image-view.tsx. */
@Component({
  selector: "section[appSidebarImage]",
  imports: [
    DesktopFileNavigation,
    FileActionButton,
    FileActionMenu,
    FileDownloadButton,
    FileSessionMenu,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-image.html",
  host: {
    class: "sidebar-file-view sidebar-file-view--desktop sidebar-image-view",
    "(keydown)": "image.keydown($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarImage {
  readonly content = input.required<ImageSidebarContent>({ alias: "appSidebarImage" });
  readonly onOpenImage = input<(item: ImageLightboxItem) => void>();
  /** Offers to edit the source of the image. */
  readonly onEdit = input<() => void>();
  readonly onViewSource = input<() => void>();

  private readonly context = inject(DETAIL_PANEL);
  private readonly panel = this.context.panel;
  protected readonly image = createImageView(() => ({
    content: this.content(),
    active: this.context.props().panelActive,
    onOpenImage: this.onOpenImage(),
    onUse: () => this.panel.interact("selection"),
  }));
  protected readonly icons = {
    expand: iconData.maximize,
    chevron: iconData.chevronDown,
    menu: { path: iconData.fileText },
  };
  protected readonly attachment = this.panel.attachment;
  protected readonly workspace = computed(() => this.context.props().fileWorkspace);
  protected readonly file = computed(() => {
    const file = this.content().file;
    return file && { scopeKey: file.artifactId ?? file.path, download: this.usedDownload(file) };
  });
  protected readonly copyAction = computed((): FileAction => {
    const feedback = this.image.feedback();
    return {
      id: "contents",
      label: t(
        feedback === "copied"
          ? "common.copied"
          : feedback === "failed"
            ? "chat.imageLightbox.copyFailed"
            : "chat.imageLightbox.copy",
      ),
      feedback: feedback ?? undefined,
      run: () => void this.image.copy("image"),
    };
  });
  protected readonly copyMenu = computed(() =>
    this.content().file?.path ? imageCopyActions(this.image, true) : [],
  );
  protected readonly editAction = computed((): FileAction | null => {
    const run = this.onEdit();
    return run ? { id: "edit", label: t("chat.detailPanel.editFile"), run } : null;
  });
  protected readonly expandAction = computed((): FileAction | null =>
    this.onOpenImage()
      ? {
          id: "expand",
          label: t("chat.imageLightbox.open", { title: this.content().title }),
          run: () => void this.image.expand(),
        }
      : null,
  );
  protected readonly hasSessionMenu = computed(
    () => this.onViewSource() !== undefined || this.attachment.command() !== null,
  );

  constructor() {
    useSessionPanelRailStyles();
  }

  private usedDownload(
    file: FilePreviewSource,
  ): (signal: AbortSignal) => Promise<FileReaderDownload | null> {
    return (signal) => {
      this.panel.interact("selection");
      return file.download(signal);
    };
  }
}
