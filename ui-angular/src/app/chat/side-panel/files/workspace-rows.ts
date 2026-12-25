import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  forwardRef,
  inject,
  input,
  signal,
} from "@angular/core";
import type { WorkspaceCatalogRow } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createDirectoryBranch, openFolder, opensInPlace } from "./directory-branch";
import { FileDisclosure } from "./file-disclosure";
import { RailRow } from "./rail-row";
import { createRowWindow, type RowWindow } from "./row-window";
import { useWorkspaceStyles } from "./side-file-styles";
import { isWorkspaceRowSelected } from "./workspace-row";

/** Lets the window of a long list measure this row. */
@Directive({ selector: "[appWindowedRow]" })
class WindowedRowElement {
  readonly appWindowedRow = input.required<RowWindow<WorkspaceCatalogRow>>();

  private readonly element = inject<ElementRef<HTMLDivElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      this.destroyRef.onDestroy(this.appWindowedRow().measureRow(this.element));
    });
  }
}

/** The rows of one folder, with the folders in them. Only a part of a long list is in the document. */
@Component({
  selector: "app-workspace-rows",
  imports: [RailRow, WindowedRowElement, forwardRef(() => WorkspaceBranch)],
  template: `
    @for (item of window.rows(); track item.row.key) {
      <div
        [appWindowedRow]="window"
        [attr.data-index]="item.index"
        [style.position]="item.top === null ? null : 'absolute'"
        [style.top]="item.top === null ? null : '0'"
        [style.left]="item.top === null ? null : '0'"
        [style.width]="item.top === null ? null : '100%'"
        [style.transform]="item.top === null ? null : 'translateY(' + item.top + 'px)'"
        (focusin)="window.focusRow(item.row.key)"
      >
        <div class="workspace-desktop__branch">
          @if (opensInPlace(item.row, workspace())) {
            <app-workspace-branch
              [row]="item.row"
              [workspace]="workspace()"
              [childrenByPath]="childrenByPath()"
              [depth]="depth()"
              [viewport]="viewport()"
              [content]="content()"
              [active]="active()"
            />
          } @else {
            <app-rail-row
              [file]="item.row"
              [workspace]="workspace()"
              [depth]="depth()"
              [directory]="item.row.directory"
              [position]="item.position"
              [setSize]="item.setSize"
              [downloadStart]="holdRow(item.row.key)"
              (toggled)="openFolder(item.row, workspace())"
            />
          }
        </div>
      </div>
    }
  `,
  host: {
    role: "list",
    "[style.position]": "window.height() === null ? null : 'relative'",
    "[style.height.px]": "window.height()",
  },
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceRows {
  readonly rows = input.required<readonly WorkspaceCatalogRow[]>();
  readonly workspace = input.required<SessionWorkspaceProps>();
  readonly childrenByPath = input.required<ReadonlyMap<string, readonly WorkspaceCatalogRow[]>>();
  readonly depth = input(0);
  /** The scroll container and what is in it. */
  readonly viewport = input<HTMLElement>();
  readonly content = input<HTMLElement>();
  /** The rows are on screen. */
  readonly active = input.required<boolean>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly opensInPlace = opensInPlace;
  protected readonly openFolder = openFolder;
  protected readonly window = createRowWindow<WorkspaceCatalogRow>(
    {
      rows: this.rows,
      selectedKey: () =>
        this.rows().find((row) => !row.directory && isWorkspaceRowSelected(row, this.workspace()))
          ?.key,
      active: this.active,
    },
    { list: () => this.element, viewport: this.viewport, content: this.content },
  );
  private readonly holds = new Map<string, () => () => void>();

  constructor() {
    useWorkspaceStyles();
  }

  protected holdRow(key: string): () => () => void {
    let hold = this.holds.get(key);
    if (!hold) {
      hold = () => this.window.holdRow(key);
      this.holds.set(key, hold);
    }
    return hold;
  }
}

/** A folder that opens in place, with its rows. */
@Component({
  selector: "app-workspace-branch",
  imports: [FileDisclosure, RailRow, TranslatePipe, WorkspaceRows],
  template: `
    <app-rail-row
      [file]="row()"
      [workspace]="workspace()"
      [depth]="depth()"
      [directory]="true"
      [expanded]="branch.expanded()"
      (toggled)="toggle($event)"
    />
    <app-file-disclosure
      variant="folder"
      [open]="branch.expanded()"
      [active]="branch.active()"
      [instant]="instant()"
    >
      <ng-template>
        @if (branch.status(); as status) {
          <div
            class="workspace-desktop__notice"
            [attr.role]="status.kind === 'failed' ? 'alert' : 'status'"
          >
            {{ status.message }}
          </div>
        }
        @if (branch.truncated()) {
          <div class="workspace-desktop__notice" role="status">
            {{ "chat.workspaceFiles.truncated" | t }}
          </div>
        }
        <app-workspace-rows
          [rows]="rows()"
          [workspace]="workspace()"
          [childrenByPath]="childrenByPath()"
          [depth]="depth() + 1"
          [viewport]="viewport()"
          [content]="content()"
          [active]="active() && branch.expanded()"
        />
      </ng-template>
    </app-file-disclosure>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceBranch {
  readonly row = input.required<WorkspaceCatalogRow>();
  readonly workspace = input.required<SessionWorkspaceProps>();
  readonly childrenByPath = input.required<ReadonlyMap<string, readonly WorkspaceCatalogRow[]>>();
  readonly depth = input.required<number>();
  readonly viewport = input<HTMLElement>();
  readonly content = input<HTMLElement>();
  readonly active = input.required<boolean>();

  protected readonly branch = createDirectoryBranch(this.row, this.workspace);
  protected readonly rows = computed(() => this.childrenByPath().get(this.branch.path()) ?? []);
  protected readonly instant = signal(true);

  protected toggle(instant: boolean): void {
    this.instant.set(instant);
    this.branch.toggle();
  }
}
