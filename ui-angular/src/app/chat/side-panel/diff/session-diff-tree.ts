import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SessionDiffFile } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { DiffStatChips } from "../../tools/cards/diff-stat-chips";
import { FileDisclosure } from "../files/file-disclosure";
import { openFolderIcon } from "../files/workspace-icons";
import { ReviewFilename } from "./review-filename";
import { type ReviewNode, reviewTree } from "./review-tree";
import { useSessionDiffStyles } from "./session-diff-styles";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** The changed files in their folders. All folders are open until the reader closes one. */
@Component({
  selector: "nav[appSessionDiffTree]",
  imports: [
    AttachmentFileIcon,
    DiffStatChips,
    FileDisclosure,
    IconDirective,
    NgTemplateOutlet,
    ReviewFilename,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    @if (nodes().length > 0) {
      <ng-container [ngTemplateOutlet]="rows" [ngTemplateOutletContext]="{ $implicit: nodes() }" />
    } @else {
      <p class="session-diff__tree-empty">{{ "chat.sessionDiff.noMatchingFiles" | t }}</p>
    }
    <ng-template #rows let-list>
      <ul>
        @for (node of asNodes(list); track node.key) {
          <li>
            @if (node.kind === "file") {
              @let isSelected = selected() === node.file.path;
              <button
                type="button"
                class="session-diff__tree-row"
                [class.is-selected]="isSelected"
                [title]="node.path"
                [attr.aria-current]="isSelected ? 'true' : null"
                (click)="fileSelect.emit(node.file.path)"
              >
                <span class="session-diff__tree-name">
                  <app-attachment-file-icon mode="preview-with-favicon" [filename]="node.name" />
                  <app-review-filename [name]="node.name" />
                </span>
                @if (statsAvailable()) {
                  <app-diff-stat-chips
                    [stat]="{ added: node.file.additions, removed: node.file.deletions }"
                  />
                }
              </button>
            } @else {
              @let isOpen = !closed().has(node.key);
              <button
                type="button"
                class="session-diff__tree-row"
                [title]="node.path"
                [attr.aria-expanded]="isOpen"
                (click)="toggle(node.key)"
              >
                <span class="session-diff__tree-name">
                  <svg [appIcon]="isOpen ? icons.openFolder : icons.folder"></svg>
                  <span appTextOverflow [title]="node.name">{{ node.name }}</span>
                </span>
              </button>
              <app-file-disclosure
                variant="review"
                [open]="isOpen"
                [active]="active()"
                [instant]="instant()"
              >
                <ng-template>
                  <ng-container
                    [ngTemplateOutlet]="rows"
                    [ngTemplateOutletContext]="{ $implicit: node.children }"
                  />
                </ng-template>
              </app-file-disclosure>
            }
          </li>
        }
      </ul>
    </ng-template>
  `,
  host: {
    class: "session-diff__tree",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffTree {
  readonly files = input.required<readonly SessionDiffFile[]>();
  readonly query = input("");
  readonly selected = input<string | null>(null);
  readonly statsAvailable = input(true);
  /** False while the tree is folded away. */
  readonly active = input(true);
  readonly instant = input(true);
  readonly label = input.required<string>();
  readonly fileSelect = output<string>();

  protected readonly icons = { folder: iconData.folder, openFolder: openFolderIcon };
  protected readonly nodes = computed(() => reviewTree(this.files(), this.query()));
  /** Another search opens all folders again. */
  protected readonly closed = linkedSignal<string, ReadonlySet<string>>({
    source: this.query,
    computation: () => new Set(),
  });
  /** Gives the variable of the template its type. */
  protected readonly asNodes = (nodes: readonly ReviewNode[]) => nodes;

  constructor() {
    useSessionDiffStyles();
  }

  protected toggle(key: string): void {
    this.closed.update((closed) => {
      const next = new Set(closed);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }
}
