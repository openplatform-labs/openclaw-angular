import { computed, untracked, type Signal } from "@angular/core";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerCodeBlocksEnglish } from "@ui/i18n/locales/en-code-blocks.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { EDITOR_IDS, EDITOR_LABELS } from "@ui/lib/editor-links.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { FileCopyAction } from "../../media/previews";
import type { DetailPanel } from "./detail-panel";
import type { FileReadingMode } from "./file-presentation";
import type { FileSessionAttachment } from "./file-session-attachment";
import type { ImageView } from "./image-view";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerCodeBlocksEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);
registerEnglishCatalog(registerChatMediaEnglish);

/** One entry of a menu or a toolbar. The view chooses the icon by `id`. */
export type FileAction = {
  readonly id: string;
  readonly label: string;
  /** A radio or checkbox entry when set. */
  readonly checked?: boolean;
  readonly choice?: "radio" | "checkbox";
  readonly disabled?: boolean;
  /** The last copy worked or failed; shown for a moment. */
  readonly feedback?: "copied" | "failed";
  readonly children?: readonly FileAction[];
  run(): void;
};

const READING_MODE_LABELS = {
  preview: "chat.detailPanel.preview",
  highlighted: "chat.detailPanel.highlightedSource",
  plain: "chat.detailPanel.plainSource",
} as const satisfies Record<FileReadingMode, string>;

export function attachToSessionAction(attachment: FileSessionAttachment): FileAction[] {
  const command = attachment.command();
  return command
    ? [
        {
          id: "attach-session",
          label: t("chat.detailPanel.attachToSession"),
          disabled: command.disabled,
          run: attachment.attach,
        },
      ]
    : [];
}

export function copyAction(panel: DetailPanel, action: FileCopyAction): FileAction {
  const feedback = panel.copy.feedback()[action];
  return {
    id: action === "path" ? "path" : "contents",
    label: t(
      feedback === "failed"
        ? "common.copyFailed"
        : feedback === "copied"
          ? "common.copied"
          : action === "path"
            ? "chat.detailPanel.copyPath"
            : "chat.detailPanel.copyContents",
    ),
    feedback,
    run: () => panel.copyFile(action),
  };
}

export type FileToolbar = {
  /** The rendered page and its source can be switched. */
  readonly htmlToggle: Signal<FileAction | null>;
  /** The choices of a file that has a rendered preview; empty for other files. */
  readonly readingModes: Signal<readonly FileAction[]>;
  /** For files without a preview. */
  readonly highlight: Signal<FileAction | null>;
  readonly wrap: Signal<FileAction>;
  readonly edit: Signal<FileAction | null>;
  /** Null unless the file is being edited. */
  readonly discard: Signal<FileAction | null>;
  readonly save: Signal<FileAction | null>;
  /** The menu beside the buttons above. */
  readonly menu: Signal<readonly FileAction[]>;
  /** One menu for everything, in a narrow panel. */
  readonly compactMenu: Signal<readonly FileAction[]>;
};

/** The commands of the desktop file viewer. */
export function createFileToolbar(
  panel: DetailPanel,
  callbacks: { reveal?: () => ((path: string) => void) | null | undefined } = {},
): FileToolbar {
  const { edit, presentation, htmlPreview } = panel;
  const file = computed(() => {
    const content = panel.content();
    return content?.kind === "file" ? content : null;
  });
  const hasPreviewMode = computed(
    () => panel.view().kind === "svg-file" || (file() !== null && panel.markdown() !== null),
  );
  const htmlToggle = computed((): FileAction | null =>
    htmlPreview.file()
      ? {
          id: htmlPreview.source() ? "preview" : "source",
          label: t(
            htmlPreview.source() ? "chat.detailPanel.preview" : "chat.detailPanel.viewSource",
          ),
          run: () => panel.toggleHtmlSource(),
        }
      : null,
  );
  const readingModes = computed(() =>
    hasPreviewMode() && !htmlPreview.file()
      ? (["preview", "highlighted", "plain"] as const).map((mode): FileAction => ({
          id: mode,
          label: t(READING_MODE_LABELS[mode]),
          choice: "radio",
          checked: presentation.readingMode() === mode,
          disabled: edit.editing(),
          run: () => presentation.setReadingMode(mode),
        }))
      : [],
  );
  const highlight = computed((): FileAction | null => {
    if (hasPreviewMode() || htmlPreview.file()) {
      return null;
    }
    const isHighlighted = presentation.readingMode() === "highlighted";
    return {
      id: "highlight",
      label: t("chat.detailPanel.syntaxHighlighting"),
      choice: "checkbox",
      checked: isHighlighted,
      disabled: edit.editing(),
      run: () => presentation.setReadingMode(isHighlighted ? "plain" : "highlighted"),
    };
  });
  const wrapLabel = computed(() =>
    t(presentation.wrap() ? "chat.codeBlock.disableWrap" : "chat.codeBlock.enableWrap"),
  );
  const wrapAction = (label: string): FileAction => ({
    id: "wrap",
    label,
    choice: "checkbox",
    checked: presentation.wrap(),
    disabled: presentation.readingMode() === "preview" || htmlPreview.showing(),
    run: () => presentation.toggleWrap(),
  });
  const editAction = (disabled: boolean): FileAction | null =>
    file()?.edit && !edit.editing()
      ? {
          id: "edit",
          label: t("chat.detailPanel.editFile"),
          disabled,
          run: () => void edit.edit(),
        }
      : null;

  const menu = (compact: boolean): FileAction[] => {
    const path = file()?.path;
    const reveal = callbacks.reveal?.();
    const entries: (FileAction | null)[] = [...attachToSessionAction(panel.attachment)];
    if (compact) {
      entries.push(
        htmlToggle(),
        ...readingModes(),
        highlight(),
        wrapAction(t("chat.detailPanel.wrapLines")),
        editAction(edit.loadingEditor()),
      );
    }
    entries.push({
      id: "find",
      label: t("chat.detailPanel.searchInFile"),
      run: () => presentation.search.toggle(),
    });
    if (path) {
      entries.push(copyAction(panel, "path"));
      if (reveal) {
        entries.push({
          id: "reveal",
          label: t("chat.detailPanel.showInFiles"),
          run: () => reveal(path),
        });
      }
    }
    if (panel.editorPath()) {
      entries.push({
        id: "editor",
        label: t("chat.detailPanel.openInEditor"),
        run: () => {},
        children: editorActions(panel),
      });
    }
    return entries.filter((entry) => entry !== null);
  };

  return {
    htmlToggle,
    readingModes,
    highlight,
    wrap: computed(() => wrapAction(wrapLabel())),
    edit: computed(() => editAction(edit.loadingEditor() && !panel.markdown())),
    discard: computed(() =>
      edit.editing()
        ? {
            id: "discard",
            label: t("chat.detailPanel.discard"),
            disabled: edit.saving(),
            run: () => edit.discard(),
          }
        : null,
    ),
    save: computed(() =>
      edit.editing()
        ? {
            id: "save",
            label: t(edit.saving() ? "common.saving" : "common.save"),
            disabled: !edit.dirty() || edit.saving(),
            run: () => void edit.save(),
          }
        : null,
    ),
    menu: computed(() => menu(false)),
    compactMenu: computed(() => menu(true)),
  };
}

/** Empty unless the Gateway runs on this computer. */
export function editorActions(panel: DetailPanel): FileAction[] {
  return panel.editorPath()
    ? EDITOR_IDS.map((editor) => ({
        id: `editor:${editor}`,
        label: EDITOR_LABELS[editor],
        run: () => panel.openInEditor(editor),
      }))
    : [];
}

/** The menu of the phone reader. */
export function mobileFileMenu(
  panel: DetailPanel,
  reveal?: ((path: string) => void) | null,
): FileAction[] {
  const content = panel.content();
  const actions = [...attachToSessionAction(panel.attachment)];
  if (content?.kind !== "file") {
    return actions;
  }
  const { path } = content;
  actions.push(copyAction(panel, "contents"));
  if (path) {
    actions.push(copyAction(panel, "path"));
    if (reveal) {
      actions.push({
        id: "reveal",
        label: t("chat.detailPanel.showInFiles"),
        run: () => reveal(path),
      });
    }
  }
  if (mobileShowsSource(panel)) {
    const isWrapped = panel.presentation.wrap();
    actions.push({
      id: "wrap",
      label: t(isWrapped ? "chat.codeBlock.disableWrap" : "chat.codeBlock.enableWrap"),
      choice: "checkbox",
      checked: isWrapped,
      run: () => panel.presentation.toggleWrap(),
    });
  }
  return actions;
}

const mobileShowsSource = ({ htmlPreview, presentation }: DetailPanel): boolean =>
  htmlPreview.file() ? htmlPreview.source() : presentation.readingMode() !== "preview";

/** Switches the phone reader between preview and source. Null for a file without a preview. */
export function mobilePreviewToggle(panel: DetailPanel): FileAction | null {
  const content = panel.content();
  if (content?.kind !== "file" || (!panel.htmlPreview.file() && !panel.markdown())) {
    return null;
  }
  const showsSource = mobileShowsSource(panel);
  return {
    id: showsSource ? "preview" : "source",
    label: t(showsSource ? "chat.workspaceFiles.preview" : "chat.detailPanel.viewSource"),
    run: () => {
      if (untracked(panel.htmlPreview.file)) {
        panel.toggleHtmlSource();
      } else {
        panel.presentation.setReadingMode(showsSource ? "preview" : "highlighted");
      }
    },
  };
}

/** The menu beside a file that is not shown as text. */
export function fileSessionMenu(
  attachment: FileSessionAttachment,
  onViewSource?: () => void,
): FileAction[] {
  const actions = attachToSessionAction(attachment);
  if (onViewSource) {
    actions.push({
      id: "source",
      label: t("chat.detailPanel.viewSource"),
      run: onViewSource,
    });
  }
  return actions;
}

/** What can be copied of an image. A path is only offered for a workspace file. */
export function imageCopyActions(image: ImageView, hasPath: boolean): FileAction[] {
  const actions: FileAction[] = [
    {
      id: "image",
      label: t("chat.imageLightbox.copy"),
      run: () => void image.copy("image"),
    },
  ];
  if (hasPath) {
    actions.push({
      id: "path",
      label: t("chat.detailPanel.copyPath"),
      run: () => void image.copy("path"),
    });
    if (image.relativePath()) {
      actions.push({
        id: "relative",
        label: t("chat.detailPanel.copyRelativePath"),
        run: () => void image.copy("relative"),
      });
    }
  }
  return actions;
}
