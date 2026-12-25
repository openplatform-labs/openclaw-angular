import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  type OnInit,
  runInInjectionContext,
  type Signal,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { TranscriptAttachmentEntry } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import {
  createMessageAttachmentAction,
  createMessageImageAction,
  type MessageMediaAction,
  ObserveElementDirective,
} from "../../media/attachments";
import { useWorkspaceMobileStyles, useWorkspaceStyles } from "./side-file-styles";
import {
  describeTranscriptAttachment,
  type TranscriptAttachmentsView,
} from "./transcript-attachments";
import { WorkspaceFilename } from "./workspace-filename";
import { WorkspaceTileBody } from "./workspace-tile-body";

/** One file or picture of the conversation, with what can be done with it. */
@Component({
  selector: "app-transcript-attachment-row",
  imports: [
    IconButton,
    IconDirective,
    ObserveElementDirective,
    TextOverflowDirective,
    Tooltip,
    TranslatePipe,
    WorkspaceFilename,
    WorkspaceTileBody,
  ],
  templateUrl: "./transcript-attachment-row.html",
  host: {
    role: "listitem",
    "[class.chat-workspace-mobile__item]": "mobile()",
    "[class.chat-workspace-mobile__item--actions]": "mobile()",
    "[class.workspace-desktop__item]": "!mobile()",
    "[class.workspace-desktop__item--actions]": "!mobile()",
    "[class.workspace-desktop__item--tile]": "grid()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptAttachmentRow implements OnInit {
  readonly entry = input.required<TranscriptAttachmentEntry>();
  readonly presentation = input.required<"desktop" | "mobile">();
  readonly view = input<"list" | "grid">("list");

  private readonly injector = inject(Injector);
  protected action!: Signal<MessageMediaAction>;
  protected readonly icons = {
    image: iconData.image,
    file: iconData.paperclip,
    next: iconData.chevronRight,
    message: iconData.messageSquare,
    alert: iconData.circleAlert,
    refresh: iconData.refresh,
  };
  protected readonly openOnClick = { openOnClick: true };
  protected readonly text = computed(() => describeTranscriptAttachment(this.entry()));
  protected readonly mobile = computed(() => this.presentation() === "mobile");
  protected readonly grid = computed(() => !this.mobile() && this.view() === "grid");

  constructor() {
    useWorkspaceStyles();
    useWorkspaceMobileStyles();
  }

  /** The key of a row contains the kind of its entry, so the kind never changes. */
  ngOnInit(): void {
    const first = this.entry();
    this.action = runInInjectionContext(this.injector, () => {
      if (first.kind === "image") {
        const entry = computed(() => {
          const next = this.entry();
          return next.kind === "image" ? next : first;
        });
        return createMessageImageAction({
          image: () => entry().image,
          options: () => entry().options,
        });
      }
      const entry = computed(() => {
        const next = this.entry();
        return next.kind === "attachment" ? next : first;
      });
      return createMessageAttachmentAction({
        item: () => entry().item,
        options: () => entry().options,
        onOpenSidebar: () => (content) => entry().onOpenSidebar(content),
      });
    });
  }

  protected open(): void {
    const { onOpen, onFocus } = this.action();
    (onOpen ?? onFocus)?.();
  }
}

/** The attachments of the conversation, below the files that match a search or in the phone list. */
@Component({
  selector: "app-workspace-transcript-attachments",
  imports: [TranscriptAttachmentRow, TranslatePipe],
  template: `
    @if (mobile() && (view().entries().length || view().notice())) {
      <div class="chat-workspace-mobile__group-heading">
        {{ "chat.workspaceFiles.attachments" | t }}
      </div>
    }
    @for (entry of view().entries(); track entry.key) {
      <app-transcript-attachment-row [entry]="entry" [presentation]="presentation()" />
    }
    @if (view().notice(); as notice) {
      <div
        [class]="mobile() ? 'chat-workspace-mobile__notice' : 'workspace-desktop__notice'"
        [attr.role]="notice.error ? 'alert' : 'status'"
      >
        {{ notice.message }}
      </div>
    }
  `,
  host: {
    role: "list",
    "[class.chat-workspace-mobile__group]": "mobile()",
    "[class.workspace-desktop__attachments]": "!mobile()",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceTranscriptAttachments {
  readonly view = input.required<TranscriptAttachmentsView>();
  readonly presentation = input.required<"desktop" | "mobile">();

  protected readonly mobile = computed(() => this.presentation() === "mobile");
  protected readonly label = computed(() => t("chat.workspaceFiles.attachments"));

  constructor() {
    useWorkspaceStyles();
    useWorkspaceMobileStyles();
  }
}
