import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatMessageMetadataEnglish } from "@ui/i18n/locales/en-chat-message-metadata.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { strokePathData } from "@ui/components/icon-data-types.ts";
import { isMovableChatQueueItem } from "@ui/lib/chat/chat-queue-order.ts";
import type { ChatQueueDisplayItem } from "@ui/lib/chat/chat-types.ts";
import { formatSenderLabel } from "@ui/lib/chat/sender-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { getChatAttachmentPreviewUrl } from "@ui/pages/chat/attachment-payload-store.ts";
import { isSteerableQueuedMessage } from "@ui/pages/chat/chat-queue.ts";
import { describeChatQueueAttachmentLabels } from "@ui/pages/chat/chat-send-presentation.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Menu } from "../../../../shared/floating/menu";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import type { MenuItem } from "../../../../shared/floating/menu-types";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";
import { Spinner } from "../../../../shared/ui/spinner";
import { ChatAuthorAvatar } from "../../../messages/bubble/chat-author-avatar";
import { ChatQueueEditField } from "./chat-queue-edit-field";
import {
  isQueueItemFailed,
  isQueueItemReconnecting,
  queueItemState,
  type ChatQueueControls,
  type QueueList,
} from "./chat-queue-model";
import { QueueMessageText } from "./queue-message-text";

registerEnglishCatalog(registerSessionNavigationEnglish);
registerChatMessageMetadataEnglish();

export const QUEUE_DRAG_MIME = "application/x-openclaw-queued-message";
const CONTROLS = "a, button, input, select, textarea";

/** One queued message. `app-chat-queue` draws it. */
@Component({
  selector: "app-chat-queue-item",
  imports: [
    ChatQueueEditField,
    ChatAuthorAvatar,
    IconButton,
    IconDirective,
    Menu,
    MenuTrigger,
    QueueMessageText,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./chat-queue-item.html",
  styleUrls: ["./styles/queue-item.css", "./styles/queue-actions.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-queue__item",
    "[class.chat-queue__item--no-avatar]": "!hasAuthor()",
    "[class.chat-queue__item--with-images]": "!!preview()",
    "[class.chat-queue__item--steered]": "steered()",
    "[class.chat-queue__item--failed]": "failed()",
    "[class.chat-queue__item--reconnect]": "reconnecting()",
    "[class.chat-queue__item--editing]": "editing()",
    "[class.chat-queue__item--drop-target]": "dropTarget()",
    "[attr.data-chat-queue-item]": "item().id",
    "[attr.data-edit-keyboard-focus]": "keyboardEdit() ? '' : null",
    "(click)": "pressed($event)",
    "(dblclick)": "pressedTwice($event)",
    "(dragover)": "dragOver($event)",
    "(dragleave)": "dropTarget.set(false)",
    "(drop)": "drop($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQueueItem {
  readonly item = input.required<ChatQueueDisplayItem>();
  readonly controls = input.required<ChatQueueControls>();
  readonly list = input.required<QueueList>();

  protected readonly icons = {
    arrowUp: iconFor("arrowUp"),
    check: iconFor("check"),
    copy: iconFor("copy"),
    grip: iconFor("gripVertical"),
    mention: iconFor("atSign"),
    more: iconFor("moreHorizontal"),
    refresh: iconFor("refresh"),
    trash: iconFor("trash"),
    waiting: strokePathData(
      "M16 5H3",
      "M16 12H3",
      "M9 19H3",
      "m16 16-3 3 3 3",
      "M21 5v12a2 2 0 0 1-2 2h-6",
    ),
    x: iconFor("x"),
  };

  private readonly injector = inject(Injector);
  protected readonly field = viewChild(ChatQueueEditField);
  protected readonly dropTarget = signal(false);
  /** The field was opened with the keyboard, so its focus ring is shown. */
  protected readonly keyboardEdit = signal(false);
  private byPointer = false;
  /** The first of two clicks was on the row itself while it could be edited. */
  private armed = false;

  protected readonly edit = computed(() => this.controls().queuedEdit);
  protected readonly editing = computed(() => this.edit()?.editingId === this.item().id);
  protected readonly hasAuthor = computed(() => Boolean(formatSenderLabel(this.item().sender)));
  protected readonly images = computed(
    () => this.item().attachments?.filter(({ mimeType }) => mimeType.startsWith("image/")) ?? [],
  );
  protected readonly preview = computed(() => {
    const [image] = this.images();
    return image ? getChatAttachmentPreviewUrl(image) : null;
  });
  protected readonly imageCount = computed(() =>
    t("chat.queue.imageCount", { count: String(this.images().length) }),
  );
  protected readonly text = computed(() => {
    const { text, attachments } = this.item();
    return (
      text.trim() ||
      describeChatQueueAttachmentLabels(
        attachments?.map(({ fileName, mimeType }) =>
          mimeType.startsWith("image/") ? undefined : fileName,
        ) ?? [],
        attachments && this.images().length,
      )
    );
  });

  protected readonly paused = computed(
    () => this.controls().pausedQueueIds?.has(this.item().id) === true,
  );
  protected readonly failed = computed(() => isQueueItemFailed(this.item()));
  protected readonly busy = computed(() => this.item().sendState === "executing-command");
  protected readonly reconnecting = computed(() =>
    isQueueItemReconnecting(this.item(), this.controls()),
  );
  protected readonly state = computed(() =>
    queueItemState(this.item(), this.controls(), this.list().mixedPause),
  );
  protected readonly steered = computed(
    () => this.item().queueMode === "steer" && this.state() === null,
  );

  private readonly steerable = computed(
    () => Boolean(this.controls().canAbort && this.controls().onQueueSteer) && !this.editing(),
  );
  protected readonly canSteer = computed(
    () => this.steerable() && isSteerableQueuedMessage(this.item()),
  );
  protected readonly showsSteer = computed(() => {
    const item = this.item();
    return (
      this.steerable() &&
      !item.localCommandName &&
      !item.intent &&
      (isSteerableQueuedMessage(item) || item.sendState === "waiting-model")
    );
  });

  private readonly segment = computed(
    () => this.list().segments.find((ids) => ids.includes(this.item().id)) ?? [],
  );
  protected readonly hasGrip = computed(
    () => Boolean(this.controls().onQueueMove) && this.list().sortable,
  );
  protected readonly canMove = computed(() => this.hasGrip() && this.segment().length > 1);

  protected readonly editable = computed(
    () =>
      Boolean(this.edit()?.onEdit) &&
      isMovableChatQueueItem(this.item()) &&
      !this.item().localCommandName,
  );
  protected readonly canEdit = computed(() => this.editable() && !this.edit()?.editingId);
  protected readonly removeBlocked = computed(() => {
    const { removing, serverQueued, cancelled } = this.item();
    return (
      removing === true ||
      (serverQueued === true && !cancelled && !this.controls().canRemoveServerQueued)
    );
  });
  protected readonly menuItems = computed((): MenuItem[] => [
    {
      id: "edit",
      label: t("chat.queue.editQueuedMessage"),
      icon: iconFor("pencil"),
      disabled: !this.canEdit(),
      onSelect: () => this.startEdit(!this.byPointer),
    },
  ]);

  private startEdit(keyboard: boolean): void {
    if (untracked(this.canEdit)) {
      this.keyboardEdit.set(keyboard);
      this.edit()?.onEdit?.(this.item().id);
    }
  }

  protected menuInput(event: Event): void {
    this.byPointer = event.type === "pointerdown";
  }

  protected pressed(event: MouseEvent): void {
    const { target } = event;
    if (!(target instanceof Element)) {
      return;
    }
    if (!this.canEdit() || target.closest(CONTROLS)) {
      this.armed = false;
    } else if (event.detail === 1) {
      this.armed = true;
    }
  }

  protected pressedTwice(event: MouseEvent): void {
    if (this.canEdit() && this.armed) {
      this.armed = false;
      event.stopPropagation();
      this.startEdit(false);
    }
  }

  protected remove(event: MouseEvent): void {
    // The second click of a double click would hit the row that took this place.
    if (event.detail <= 1) {
      this.controls().onQueueRemove(this.item().id);
    }
  }

  protected dragStart(event: DragEvent): void {
    if (this.canMove() && event.dataTransfer) {
      event.dataTransfer.setData(QUEUE_DRAG_MIME, this.item().id);
      event.dataTransfer.effectAllowed = "move";
    }
  }

  protected dragOver(event: DragEvent): void {
    if (this.canMove() && event.dataTransfer?.types.includes(QUEUE_DRAG_MIME)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      this.dropTarget.set(true);
    }
  }

  protected drop(event: DragEvent): void {
    this.dropTarget.set(false);
    const id = this.canMove() ? event.dataTransfer?.getData(QUEUE_DRAG_MIME) : undefined;
    if (id && id !== this.item().id && this.segment().includes(id)) {
      event.preventDefault();
      this.controls().onQueueMove?.(id, this.item().id);
    }
  }

  protected moveByKey(event: KeyboardEvent): void {
    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    const handle = event.currentTarget;
    if (!this.canMove() || step === 0 || !(handle instanceof HTMLButtonElement)) {
      return;
    }
    event.preventDefault();
    const { id } = this.item();
    const target = this.segment()[this.segment().indexOf(id) + step];
    if (target) {
      this.controls().onQueueMove?.(id, target);
      // The browser drops the focus of an element that moves.
      afterNextRender(
        () => {
          const { activeElement, body } = handle.ownerDocument;
          if (handle.isConnected && !handle.disabled && activeElement === body) {
            handle.focus({ preventScroll: true });
          }
        },
        { injector: this.injector },
      );
    }
  }
}
