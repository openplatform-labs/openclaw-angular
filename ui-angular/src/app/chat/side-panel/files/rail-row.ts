import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  type OnInit,
  output,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { WorkspaceCatalogFile } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { CopyButton } from "../../../shared/ui/copy-button";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import type { FileDownload } from "../../media/previews/file-download";
import { useWorkspaceStyles } from "./side-file-styles";
import { WorkspaceFilename } from "./workspace-filename";
import { openFolderIcon } from "./workspace-icons";
import {
  canDownloadWorkspaceRow,
  createWorkspaceRowDownload,
  describeWorkspaceRow,
  openWorkspaceRow,
} from "./workspace-row";
import { WorkspaceActivity, WorkspaceTileBody } from "./workspace-tile-body";

/**
 * One file or folder of the catalog. A click opens a file; on the desktop a double click keeps its
 * tab. Source: RailRow in chat-session-workspace-row.tsx.
 */
@Component({
  selector: "app-rail-row",
  imports: [
    AttachmentFileIcon,
    CopyButton,
    IconDirective,
    TranslatePipe,
    WorkspaceActivity,
    WorkspaceFilename,
    WorkspaceTileBody,
  ],
  template: `
    @let row = text();
    @if (isTile()) {
      <button
        type="button"
        class="workspace-desktop__row workspace-desktop__tile"
        [class.is-active]="row.selected"
        [title]="row.name"
        [attr.aria-label]="row.label"
        [attr.aria-description]="row.activity?.label"
        [attr.aria-current]="row.selected ? 'true' : null"
        (click)="open()"
        (dblclick)="open('pinned')"
      >
        <app-workspace-tile-body
          [name]="row.name"
          [mimeType]="row.mimeType"
          [caption]="true"
          [activity]="row.activity?.label"
          [changed]="row.activity?.changed ?? false"
        />
      </button>
    } @else {
      <button
        type="button"
        class="workspace-desktop__row"
        [class.is-active]="row.selected"
        [style.padding-inline-start]="indent()"
        [attr.aria-label]="row.label"
        [attr.aria-description]="row.activity?.label"
        [attr.aria-current]="row.selected ? 'true' : null"
        [attr.aria-expanded]="isTreeFolder() ? expanded() : null"
        (click)="activate($event)"
        (dblclick)="keep()"
      >
        @if (row.directory) {
          <span class="workspace-desktop__folder-icon">
            <svg [appIcon]="expanded() ? icons.openFolder : icons.folder"></svg>
          </span>
        } @else {
          <app-attachment-file-icon
            mode="preview-with-favicon"
            [filename]="row.name"
            [mimeType]="row.mimeType"
          />
        }
        <span class="workspace-desktop__identity">
          <span class="workspace-desktop__name-line">
            <app-workspace-filename [name]="row.name" />
            @if (row.activity; as activity) {
              <app-workspace-activity [label]="activity.label" [changed]="activity.changed" />
            }
          </span>
          @if (row.location !== null) {
            <span class="workspace-desktop__location">{{ row.location }}</span>
          }
          @if (row.details) {
            <span class="workspace-desktop__location">{{ row.details }}</span>
          }
          @if (row.missing) {
            <span class="workspace-desktop__location">{{ "chat.workspaceFiles.missing" | t }}</span>
          }
        </span>
      </button>
      @if (row.hasActions) {
        <span
          class="workspace-desktop__actions"
          role="group"
          [attr.aria-label]="'chat.workspaceFiles.actions' | t"
        >
          <button
            type="button"
            class="workspace-desktop__action"
            [title]="'chat.workspaceFiles.preview' | t"
            [attr.aria-label]="'chat.workspaceFiles.preview' | t"
            (click)="open()"
          >
            <svg [appIcon]="icons.eye"></svg>
          </button>
          @if (canDownload()) {
            @let label =
              (download.pending()
                ? "chat.detailPanel.downloading"
                : "chat.detailPanel.downloadFile"
              ) | t;
            <button
              type="button"
              class="workspace-desktop__action"
              [title]="label"
              [disabled]="row.missing || download.pending()"
              [attr.aria-label]="label"
              [attr.aria-busy]="download.pending() ? 'true' : null"
              (click)="download.start()"
            >
              <svg [appIcon]="icons.download"></svg>
            </button>
          }
          @if (!file().artifactId) {
            <app-copy-button
              bare
              [text]="file().path"
              [label]="'chat.workspaceFiles.copyPath' | t"
            />
          }
        </span>
      }
    }
  `,
  host: {
    role: "listitem",
    class: "workspace-desktop__item",
    "[class.workspace-desktop__item--actions]": "text().hasActions && !isTile()",
    "[attr.aria-posinset]": "position()",
    "[attr.aria-setsize]": "setSize()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RailRow implements OnInit {
  readonly file = input.required<WorkspaceCatalogFile>();
  readonly workspace = input.required<SessionWorkspaceProps>();
  readonly depth = input(0);
  readonly directory = input<boolean>(false);
  readonly expanded = input<boolean>(false);
  readonly searching = input<boolean>(false);
  readonly position = input<number | null>(null);
  readonly setSize = input<number | null>(null);
  readonly view = input<"list" | "grid">("list");
  /** Keeps the row in the document until the returned function runs. */
  readonly downloadStart = input<() => () => void>();
  /** A folder was activated. True without movement, for the keyboard. */
  readonly toggled = output<boolean>();

  private readonly injector = inject(Injector);
  protected download!: FileDownload;
  protected readonly icons = {
    folder: iconData.folder,
    openFolder: openFolderIcon,
    eye: iconData.eye,
    download: iconData.download,
  };
  protected readonly text = computed(() =>
    describeWorkspaceRow(this.file(), this.workspace(), {
      directory: this.directory(),
      searching: this.searching(),
    }),
  );
  protected readonly isTile = computed(() => this.view() === "grid" && !this.directory());
  /** Without a presentation a folder opens in place of the list, so it is not a disclosure. */
  protected readonly isTreeFolder = computed(
    () => this.directory() && this.workspace().presentation !== undefined,
  );
  protected readonly canDownload = computed(() =>
    canDownloadWorkspaceRow(this.file(), this.workspace()),
  );
  protected readonly indent = computed(
    () =>
      `min(calc(8px + ${this.depth()} * var(--workspace-tree-step, 16px)), max(8px, calc(100% - 100px)))`,
  );

  constructor() {
    useWorkspaceStyles();
  }

  ngOnInit(): void {
    this.download = createWorkspaceRowDownload(this.file, this.workspace, {
      injector: this.injector,
      onStart: () => this.downloadStart()?.() ?? (() => undefined),
    });
  }

  protected activate(event: MouseEvent): void {
    if (this.directory()) {
      this.toggled.emit(event.detail === 0);
    } else {
      this.open();
    }
  }

  protected keep(): void {
    if (!this.directory()) {
      this.open("pinned");
    }
  }

  protected open(disposition?: "pinned"): void {
    openWorkspaceRow(this.file(), this.workspace(), disposition);
  }
}
