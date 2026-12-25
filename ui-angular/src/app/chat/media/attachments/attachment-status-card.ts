import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import type { MessageContentItem } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { attachmentContextCopyRef } from "@ui/pages/chat/components/chat-attachment-context-copy.ts";
import { omittedMediaReason } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { AttachmentFileIcon } from "./attachment-file-icon";

registerEnglishCatalog(registerChatComposerEnglish);

export type OmittedMediaItem = Extract<MessageContentItem, { type: "omitted_media" }>;

type StatusAction = {
  readonly kind: "allow" | "retry" | "find" | "open";
  readonly text: string;
  readonly label: string | null;
  readonly title: string | null;
  run(): void;
};

/**
 * A file that is still checked (no `reason`), or that cannot be shown, with the reason and the one
 * step that helps: allow, retry, find in the files or open the original.
 *
 * Port of AssistantAttachmentStatusCard in
 * ui/src/pages/chat/components/chat-message-attachment-status-solid.tsx.
 */
@Component({
  selector: "app-assistant-attachment-status-card",
  imports: [AttachmentFileIcon, IconDirective, TranslatePipe],
  template: `
    <div class="chat-assistant-attachment-card__header">
      <div class="chat-assistant-attachment-card__identity">
        <app-attachment-file-icon
          [filename]="label()"
          [mimeType]="mimeType()"
          mode="preview-with-favicon"
          [unavailable]="unavailable()"
        />
        <span class="chat-assistant-attachment-card__details">
          <span
            class="chat-assistant-attachment-card__title"
            [title]="path() ?? label()"
            [attr.tabindex]="path() ? 0 : null"
            >{{ label() }}</span
          >
          <span
            class="chat-assistant-attachment-card__meta chat-assistant-attachment-card__status-meta"
            [class.skeleton]="!unavailable()"
            [class.skeleton-line]="!unavailable()"
            [attr.aria-hidden]="unavailable() ? null : 'true'"
          >
            <span class="chat-assistant-attachment-card__status-badge">{{
              badge() || reason()
            }}</span>
            @if (badge() && reason()) {
              &ngsp;<span
                class="chat-assistant-attachment-card__status-separator"
                aria-hidden="true"
                >·</span
              >&ngsp;<span class="chat-assistant-attachment-card__status-reason">{{
                reason()
              }}</span>
            }
          </span>
        </span>
      </div>
      @if (action(); as action) {
        <button
          class="chat-assistant-attachment-card__action chat-assistant-attachment-card__action--labeled"
          [class.chat-assistant-attachment-card__allow]="action.kind === 'allow'"
          [class.chat-assistant-attachment-card__retry]="action.kind === 'retry'"
          type="button"
          [attr.aria-label]="action.label"
          [attr.title]="action.title"
          (click)="action.run()"
        >
          @if (action.kind === "retry") {
            <svg [appIcon]="icons.refresh"></svg>
            <span class="chat-assistant-attachment-card__action-label">{{ action.text }}</span>
          } @else {
            {{ action.text }}
          }
        </button>
      } @else if (!unavailable()) {
        <span
          class="chat-assistant-attachment-card__actions chat-assistant-attachment-card__actions--loading"
          aria-hidden="true"
          [attr.data-label]="'chat.attachments.open' | t"
        >
          <span class="chat-assistant-attachment-card__action-skeleton skeleton"></span>
        </span>
      }
    </div>
    @if (originalBelow(); as open) {
      <button
        type="button"
        class="chat-assistant-attachment-card__action chat-assistant-attachment-card__action--labeled chat-assistant-attachment-card__original"
        (click)="open()"
      >
        {{ "chat.attachments.openOriginal" | t }}
      </button>
    }
  `,
  host: {
    class: "chat-assistant-attachment-card chat-assistant-attachment-card--blocked",
    "[class.chat-assistant-attachment-card--checking]": "!unavailable()",
    "[class.chat-assistant-attachment-card--recoverable]": "unavailable() && !!action()",
    "[class.chat-assistant-attachment-card--definitive]": "unavailable() && !action()",
    "[attr.aria-busy]": 'unavailable() ? null : "true"',
  },
  styleUrls: [
    "./styles/attachment-card.css",
    "./styles/attachment-card-actions.css",
    "./styles/attachment-status-card.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantAttachmentStatusCard {
  readonly label = input.required<string>();
  readonly mimeType = input<string>();
  /** Short state in front of the reason. */
  readonly badge = input.required<string>();
  /** Undefined while the file is checked. */
  readonly reason = input<string>();
  /** The original address, as the title of the name. */
  readonly path = input<string>();
  /** Names the file in the label of the retry button. */
  readonly retryTarget = input<string>();
  // The first of these that is there becomes the button of the card.
  readonly onAllow = input<() => void>();
  readonly onRetry = input<() => void>();
  readonly onFindWorkspaceFile = input<() => void>();
  readonly onOpen = input<() => void>();

  protected readonly icons = iconData;
  protected readonly unavailable = computed(() => this.reason() !== undefined);
  protected readonly action = computed((): StatusAction | null => {
    const allow = this.onAllow();
    const retry = this.onRetry();
    const find = this.onFindWorkspaceFile();
    const open = this.onOpen();
    if (allow) {
      const text = t("chat.attachments.allowImage");
      return { kind: "allow", text, label: null, title: null, run: allow };
    }
    if (retry) {
      const text = t("common.retry");
      const name = this.retryTarget();
      const label = name ? t("chat.attachments.retryFor", { action: text, name }) : text;
      return { kind: "retry", text, label, title: text, run: retry };
    }
    if (find) {
      const text = t("chat.attachments.findInFiles");
      const label = t("chat.attachments.findInFilesFor", { name: this.label() });
      return { kind: "find", text, label, title: null, run: find };
    }
    return open
      ? {
          kind: "open",
          text: t("chat.attachments.openOriginal"),
          label: null,
          title: null,
          run: open,
        }
      : null;
  });
  /** The original stays within reach when another step comes first. */
  protected readonly originalBelow = computed(() =>
    this.onRetry() || this.onAllow() ? this.onOpen() : undefined,
  );

  constructor() {
    attachmentContextCopyRef(() => ({ name: this.label() }))(
      inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    );
  }
}

/** Pictures that the history leaves out, because they are too large. */
@Component({
  selector: "app-omitted-media",
  imports: [AssistantAttachmentStatusCard, TranslatePipe],
  template: `
    @for (item of items(); track $index) {
      <app-assistant-attachment-status-card
        [label]="'chat.attachments.image' | t"
        [badge]="'chat.attachments.history' | t"
        [reason]="reason(item)"
      />
    }
  `,
  host: { "[style.display]": '"contents"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OmittedMedia {
  readonly items = input.required<readonly OmittedMediaItem[]>();
  protected readonly reason = (item: OmittedMediaItem) => omittedMediaReason(item.media.sizeBytes);
}

/** Stands for the pairing QR codes of a message that can no longer be scanned. */
@Component({
  selector: "app-pairing-qr-notices",
  imports: [IconDirective, TranslatePipe],
  template: `
    @for (notice of notices(); track $index) {
      <div
        class="chat-assistant-attachment-card chat-assistant-attachment-card--blocked chat-pairing-qr-expired"
      >
        <span class="chat-pairing-qr-expired__icon" aria-hidden="true">
          <svg [appIcon]="icons.alertTriangle"></svg>
        </span>
        <div class="chat-pairing-qr-expired__content">
          <div class="chat-pairing-qr-expired__heading">
            <span class="chat-pairing-qr-expired__title">{{
              "chat.pairingQrExpired.title" | t
            }}</span>
            <span class="chat-pairing-qr-expired__badge">{{
              "chat.pairingQrExpired.badge" | t
            }}</span>
          </div>
          <div class="chat-assistant-attachment-card__reason">
            {{ "chat.pairingQrExpired.reason" | t }}
          </div>
        </div>
      </div>
    }
  `,
  host: { "[class.chat-pairing-qr-notices]": "count() > 0", "[hidden]": "count() === 0" },
  styleUrls: ["./styles/attachment-card.css", "./styles/pairing-qr.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PairingQrNotices {
  readonly count = input.required<number>();
  protected readonly icons = iconData;
  protected readonly notices = computed(() => Array.from({ length: this.count() }));
}
