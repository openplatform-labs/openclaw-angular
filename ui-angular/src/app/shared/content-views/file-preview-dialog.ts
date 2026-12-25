import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from "@angular/core";
import folderIcon from "@carbon/icons/es/folder/16.js";
import searchIcon from "@carbon/icons/es/search/16.js";
import { foldSearchCase } from "@openclaw-src/shared/search-case.js";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsButton } from "../carbon/elements/button";
import { CdsTag } from "../carbon/elements/tag";
import { IconDirective } from "../carbon/icon.directive";
import { DialogHeader } from "../dialogs/dialog-header";
import { ModalActions } from "../dialogs/modal-actions";
import { ModalDialog } from "../dialogs/modal-dialog";
import { PanelLoadingSkeleton } from "../panel/loading-skeleton";
import { CopyButton } from "../ui/copy-button";
import { HeaderSearchField } from "../ui/header-search";
import { Kbd, KeyboardHintsService } from "../ui/kbd";
import { FilePreviewDocument } from "./file-preview-document";

registerEnglishCatalog(registerFilePreviewEnglish);

export type FilePreviewFile = {
  readonly path: string;
  /** Written out, for example "2.1 KB". */
  readonly size: string;
  readonly contents: string;
  /** Shown instead of the contents. */
  readonly message?: string;
};

/** Loading and errors of the list or of the open file. */
export type FilePreviewStatus = { readonly loading?: boolean; readonly error?: unknown };

type Folder = {
  readonly path: string;
  readonly name: string;
  readonly files: readonly FilePreviewFile[];
  readonly folders: readonly Folder[];
};

const KIND_NAMES: Readonly<Record<string, string>> = {
  md: "Markdown",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  ts: "TypeScript",
  js: "JavaScript",
  py: "Python",
};
const KIND_KEYS: Readonly<Record<string, string>> = {
  "": "filePreview.kind.file",
  txt: "filePreview.kind.text",
  sh: "filePreview.kind.shell",
};

const sameItems = (previous: readonly unknown[], next: readonly unknown[]) =>
  previous.length === next.length && previous.every((value, index) => value === next[index]);

function folderOf(
  path: string,
  files: readonly FilePreviewFile[],
  directories: readonly string[],
): Folder {
  const inside = files.filter((file) => file.path.startsWith(path));
  const names = [...inside.map((file) => file.path), ...directories.map((name) => `${name}/`)]
    .filter((candidate) => candidate.startsWith(path))
    .map((candidate) => candidate.slice(path.length).split("/"))
    .flatMap(([name, ...rest]) => (name && rest.length > 0 ? [name] : []));
  return {
    path,
    name: path.split("/").at(-2) ?? "",
    files: inside.filter((file) => !file.path.slice(path.length).includes("/")),
    folders: [...new Set(names)]
      .toSorted()
      .map((name) => folderOf(`${path}${name}/`, inside, directories)),
  };
}

/**
 * Files to look through, in a dialog. As "files" it is a list with a search over names and
 * contents, where the field keeps the focus and the arrow keys choose. As "document" it is a folder
 * tree beside formatted text, whose links lead to the other files:
 *
 *     <openclaw-file-preview-modal
 *       [files]="files()"
 *       [(activePath)]="path"
 *       (closeRequest)="close()"
 *     />
 */
@Component({
  selector: "openclaw-file-preview-modal",
  imports: [
    CdsButton,
    CdsTag,
    CopyButton,
    DialogHeader,
    FilePreviewDocument,
    HeaderSearchField,
    IconDirective,
    Kbd,
    ModalActions,
    ModalDialog,
    NgTemplateOutlet,
    PanelLoadingSkeleton,
    TranslatePipe,
  ],
  templateUrl: "./file-preview-dialog.html",
  styleUrl: "./file-preview-dialog.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilePreviewDialog {
  readonly files = input.required<readonly FilePreviewFile[]>();
  readonly activePath = model("");
  readonly query = model("");
  readonly layout = input<"files" | "document">("files");
  /** Folders without files, for the tree. */
  readonly directories = input<readonly string[]>([]);
  readonly label = input<string>();
  readonly listLabel = input<string>();
  readonly searchPlaceholder = input<string>();
  /** Where the files come from, next to what is known about the open one. */
  readonly contextLabel = input<string>();
  readonly emptyTitle = input<string>();
  readonly emptySubtitle = input<string>();
  readonly copyLabel = input<string>();
  readonly notice = input<string>();
  readonly listStatus = input<FilePreviewStatus>({});
  readonly fileStatus = input<FilePreviewStatus>({});
  readonly closeRequest = output();
  readonly retry = output();

  private readonly i18n = inject(I18nService);
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>("frame");
  private readonly search = viewChild(HeaderSearchField);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>("scroller");
  protected readonly hints = inject(KeyboardHintsService).visible;
  protected readonly icons = { folder: folderIcon, search: searchIcon };

  protected readonly searchable = computed(() => this.layout() === "files");
  protected readonly shownLabel = computed(() => this.label() || this.i18n.t("filePreview.label"));
  protected readonly shown = computed(() => {
    const query = this.searchable() ? foldSearchCase(this.query().trim()) : "";
    const files = this.files();
    return query
      ? files.filter((file) => foldSearchCase(`${file.path}\n${file.contents}`).includes(query))
      : files;
  });
  protected readonly active = computed(() => {
    const files = this.shown();
    return files.find((file) => file.path === this.activePath()) ?? files[0];
  });
  protected readonly tree = computed(() => folderOf("", this.shown(), this.directories()));
  protected readonly count = computed(() => {
    const total = String(this.files().length);
    const count = String(this.shown().length);
    return count === total
      ? this.i18n.t("filePreview.fileCount", { count })
      : this.i18n.t("filePreview.filteredFileCount", { count, total });
  });
  protected readonly kind = computed(() => {
    const extension = this.active()?.path.split(".").pop()?.toLowerCase() ?? "";
    const key = KIND_KEYS[extension];
    return key ? this.i18n.t(key) : (KIND_NAMES[extension] ?? extension.toUpperCase());
  });
  protected readonly loading = computed(
    () => Boolean(this.listStatus().loading) || Boolean(this.fileStatus().loading),
  );
  protected readonly failure = computed(() => {
    const error = this.listStatus().error ?? this.fileStatus().error;
    return error === undefined || error === null ? undefined : formatUiError(error);
  });

  private readonly shownDocument = computed(
    () => {
      const file = this.active();
      return [this.layout(), this.query(), file?.path, file?.contents, file?.message];
    },
    { equal: sameItems },
  );
  private readonly selection = computed(
    () => [this.activePath(), this.query(), this.files(), this.layout()],
    { equal: sameItems },
  );
  private focusedPath: string | undefined;

  constructor() {
    afterRenderEffect(() => {
      this.shownDocument();
      untracked(() => this.scroller()?.nativeElement.scrollTo?.({ top: 0, left: 0 }));
    });
    afterRenderEffect(() => {
      this.selection();
      untracked(() => {
        this.activeItem()?.scrollIntoView?.({ block: "nearest" });
        const path = this.activePath();
        if (this.focusedPath !== undefined && this.focusedPath !== path && !this.searchable()) {
          this.activeItem()?.focus({ preventScroll: true });
        }
        this.focusedPath = path;
      });
    });
  }

  protected readonly initialFocus = (): HTMLElement | null =>
    this.search()?.element ??
    this.activeItem() ??
    this.frame().nativeElement.querySelector<HTMLElement>(".oc-dialog__close");

  protected choose(path: string): void {
    this.activePath.set(path);
    this.search()?.element.focus({ preventScroll: true });
  }

  /** A click in the list leaves the focus in the search field. */
  protected keepFocus(event: Event): void {
    if (this.searchable()) {
      event.preventDefault();
    }
  }

  protected followLink(path: string): void {
    if (this.files().some((file) => file.path === path)) {
      this.choose(path);
    }
  }

  protected handleKey(event: KeyboardEvent): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    // The page behind the dialog must not scroll, not even when there is nothing to choose.
    event.preventDefault();
    event.stopPropagation();
    const paths = this.items()
      .filter((item) => !item.closest("details:not([open])"))
      .flatMap((item) => item.dataset["path"] ?? []);
    const current = Math.max(0, paths.indexOf(this.active()?.path ?? ""));
    const next = paths[current + (event.key === "ArrowDown" ? 1 : -1)];
    if (next !== undefined) {
      this.choose(next);
    }
  }

  private items(): HTMLElement[] {
    return [...this.frame().nativeElement.querySelectorAll<HTMLElement>("button.item")];
  }

  private activeItem(): HTMLElement | null {
    return this.frame().nativeElement.querySelector<HTMLElement>("button.item.active");
  }
}
