import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  type OnInit,
  runInInjectionContext,
  untracked,
  viewChild,
} from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { localEditorFilePath } from "@ui/app/native-editor-locality.runtime.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import type { SessionSplitDiffRow } from "@ui/lib/chat/session-diff-split.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  diffStat,
  FILE_STATUS_LABELS,
  splitPath,
} from "@ui/pages/chat/components/session-diff-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { DiffBlock } from "../../tools/cards/diff-block";
import { createDiffPresentation, type DiffPresentation } from "../../tools/cards/diff-presentation";
import { DiffStatChips } from "../../tools/cards/diff-stat-chips";
import { FileDisclosure } from "../files/file-disclosure";
import { ReviewFilename } from "./review-filename";
import type { SessionDiff } from "./session-diff";
import { SessionDiffGap } from "./session-diff-gap";
import { sessionDiffIcons } from "./session-diff-icons";
import type { SessionDiffEntry } from "./session-diff-model";
import { SessionSplitDiff } from "./session-split-diff";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const LINE_HEIGHT = 19;
const MIN_BODY_HEIGHT = 80;
const MAX_BODY_HEIGHT = 12_000;

/** One changed file: its heading, and its changes while it is open. */
@Component({
  selector: "section[appSessionDiffFile]",
  imports: [
    AttachmentFileIcon,
    DiffBlock,
    DiffStatChips,
    FileDisclosure,
    IconButton,
    IconDirective,
    NgTemplateOutlet,
    ReviewFilename,
    SessionDiffGap,
    SessionSplitDiff,
    TextOverflowDirective,
    TranslatePipe,
  ],
  templateUrl: "./session-diff-file.html",
  host: {
    class: "session-diff__file",
    "[class.is-selected]": "diff().desktop() && diff().selectedPath() === file().path",
    "[attr.data-status]": "file().status",
    "[attr.data-collapsed]": "isCollapsed()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffFile implements OnInit {
  readonly entry = input.required<SessionDiffEntry>({ alias: "appSessionDiffFile" });
  readonly diff = input.required<SessionDiff>();
  readonly result = input.required<SessionsDiffResult>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toggleButton = viewChild.required<ElementRef<HTMLButtonElement>>("toggle");

  protected readonly icons = {
    chevron: iconData.chevronRight,
    more: iconData.moreHorizontal,
    open: sessionDiffIcons.open,
  };
  protected presentation!: DiffPresentation;
  protected readonly file = computed(() => this.entry().file);
  protected readonly parsed = computed(() => this.entry().source.parsed);
  protected readonly isCollapsed = computed(() => this.diff().isCollapsed(this.file().path));
  protected readonly path = computed(() => splitPath(this.file().path));
  protected readonly status = computed(() => {
    const [letter, label] = FILE_STATUS_LABELS[this.file().status] ?? FILE_STATUS_LABELS.modified;
    return { letter, label: t(label) };
  });
  protected readonly label = computed(() => `${this.file().path} — ${this.status().label}`);
  protected readonly title = computed(() => {
    const { oldPath, path } = this.file();
    return oldPath ? `${oldPath} → ${path}` : path;
  });
  protected readonly stat = computed(() => {
    const file = this.file();
    return this.diff().desktop() || this.diff().mobile()
      ? { added: file.additions, removed: file.deletions }
      : diffStat(file);
  });
  protected readonly hasStat = computed(
    () => this.result().unavailableReason !== "workspace_stopped",
  );
  /** Reserves the height of the changes that are not drawn yet because they are far away. */
  protected readonly intrinsicSize = computed(() => {
    const lines = this.parsed() ? this.entry().source.lines().length : 2;
    const height = Math.max(MIN_BODY_HEIGHT, Math.min(MAX_BODY_HEIGHT, lines * LINE_HEIGHT));
    return `auto ${height}px`;
  });
  protected readonly note = computed(() => {
    if (this.file().binary === true) {
      return t("chat.sessionDiff.binaryFile");
    }
    if (this.parsed()) {
      return null;
    }
    return t(
      this.result().unavailableReason === "workspace_stopped"
        ? "chat.sessionDiff.workspaceStoppedFile"
        : "chat.sessionDiff.previewUnavailable",
    );
  });
  /** A desktop file keeps its rows while it folds away. */
  private readonly rows = linkedSignal<
    SessionSplitDiffRow[] | undefined,
    readonly SessionSplitDiffRow[]
  >({
    source: () => this.diff().pairedRows().get(this.entry()),
    computation: (rows, previous) =>
      rows ?? (untracked(this.diff).desktop() ? previous?.value : undefined) ?? [],
  });

  ngOnInit(): void {
    const { diff, entry, isCollapsed, rows } = this;
    this.presentation = runInInjectionContext(this.injector, () =>
      createDiffPresentation({
        get active() {
          return diff().active() && !isCollapsed();
        },
        get lines() {
          return entry().source.lines();
        },
        get file() {
          return entry().file;
        },
        get rows() {
          return rows();
        },
        get wordDiffs() {
          return diff().desktop() ? diff().wordDiffs() : true;
        },
      }),
    );
    const release = diff().registerFile(entry().file.path, {
      element: this.element,
      toggle: () => this.toggleButton().nativeElement,
      presentation: this.presentation,
    });
    this.destroyRef.onDestroy(release);
  }

  /** On the desktop the whole heading opens the file. */
  protected toggleFromHeader(event: Event): void {
    if (
      this.diff().desktop() &&
      event.target instanceof Element &&
      !event.target.closest("button")
    ) {
      this.diff().toggleFile(this.file().path);
      this.toggleButton().nativeElement.focus({ preventScroll: true });
    }
  }

  protected openMenu(event: Event): void {
    const diff = this.diff();
    const { inputs } = diff;
    const file = this.file();
    const { root } = this.result();
    const desktop = diff.desktop();
    const canOpenView =
      desktop &&
      Boolean(inputs.openFileView()) &&
      file.status !== "deleted" &&
      file.binary !== true;
    diff.openMenu(event, {
      kind: "file",
      path: file.path,
      absolutePath:
        (root && localEditorFilePath({ root, path: file.path }, inputs.execNode())) || undefined,
      canOpenFile: Boolean(inputs.openFile()),
      canReveal: Boolean(inputs.revealFile()),
      collapsed: this.isCollapsed(),
      canFold: this.presentation.visibility().starts.size > 0,
      desktop,
      mobile: diff.mobile(),
      canReadMarkdown: canOpenView && /\.(?:md|markdown)$/i.test(file.path),
      canViewSource: canOpenView,
      canEdit: canOpenView ? inputs.canEditFile()?.(file.path) : false,
    });
  }
}
