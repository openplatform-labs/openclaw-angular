import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  type TemplateRef,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { MessageReactionSummary } from "@openclaw/gateway-protocol";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MessageReactionPlacement } from "@ui/pages/chat/components/chat-message-reaction-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { flag } from "../../../shared/carbon/carbon-element";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { Popover, PopoverBody } from "../../../shared/floating/popover";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { LoadingState } from "../../../shared/ui/loading-state";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { ReactionBackButton } from "./reaction-back-button";
import { QUICK_REACTIONS } from "./reaction-emoji";
import { useMessageStyles } from "./message-styles";

registerEnglishCatalog(registerChatSessionEnglish);

export type MessageReactionChoice = { emoji: string; remove: boolean };

/**
 * The button that opens the reactions of a message: six quick ones, and behind "More" all emoji
 * with a search. With `summary` the button shows the reactions that are there. `disabled` keeps
 * the list of reactions readable and takes the choice away.
 */
@Component({
  selector: "openclaw-message-reaction-picker",
  imports: [
    ChatImportBoundary,
    IconDirective,
    LoadingState,
    NgTemplateOutlet,
    Popover,
    PopoverBody,
    ReactionBackButton,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./message-reaction-picker.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageReactionPicker {
  readonly activeEmoji = input.required<ReadonlySet<string>>();
  readonly placement = input.required<MessageReactionPlacement>();
  readonly summary = input<TemplateRef<unknown>>();
  readonly summaryLabel = input<string>();
  readonly summaryDetails = input<TemplateRef<unknown>>();
  readonly reactions = input<readonly MessageReactionSummary[]>([]);
  readonly disabled = input(false, { transform: flag });
  readonly picked = output<MessageReactionChoice>();

  protected readonly quick = QUICK_REACTIONS;
  protected readonly moreIcon = iconFor("moreHorizontal");
  /** The popover is made on the first use, because every message has a picker. */
  protected readonly activated = signal(false);
  protected readonly custom = signal(false);
  protected readonly selected = computed(() => [...this.activeEmoji()]);

  private readonly injector = inject(Injector);
  private readonly document =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.ownerDocument;
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>("trigger");
  protected readonly popover = viewChild(Popover);
  private readonly palette = viewChildren<ElementRef<HTMLButtonElement>>("choice");
  private readonly backButton = viewChild(ReactionBackButton, { read: ElementRef });
  private focusSearch: (() => void) | undefined;

  protected readonly emojiPanel = lazyComponent(() =>
    import("./reaction-emoji-panel").then((module) => module.ReactionEmojiPanel),
  );
  protected readonly emojiPanelInputs = computed(() => ({
    selected: this.selected(),
    pick: this.select,
    back: this.showPalette,
    focusRef: (focus: () => void) => (this.focusSearch = focus),
  }));

  constructor() {
    useMessageStyles();
  }

  protected toggle(): void {
    const popover = this.popover();
    if (popover?.isOpen()) {
      popover.close();
    } else if (popover) {
      popover.openFrom(this.trigger().nativeElement);
    } else {
      this.activated.set(true);
      afterNextRender(() => this.popover()?.openFrom(this.trigger().nativeElement), {
        injector: this.injector,
      });
    }
  }

  protected readonly select = (emoji: string): void => {
    if (this.disabled()) {
      return;
    }
    this.picked.emit({ emoji, remove: this.activeEmoji().has(emoji) });
    this.popover()?.close();
  };

  protected readonly showPalette = (): void => {
    this.reset();
    this.focusAfterRender();
  };

  protected showCustom(): void {
    this.custom.set(true);
    this.focusAfterRender();
  }

  protected reset(): void {
    this.custom.set(false);
    this.focusSearch = undefined;
  }

  protected focusContent(): void {
    const popover = this.popover();
    if (!popover?.isOpen()) {
      return;
    }
    if (this.disabled()) {
      popover.overlay.surface.focus();
    } else if (this.custom()) {
      if (this.focusSearch) {
        this.focusSearch();
      } else {
        this.backButton()?.nativeElement.focus();
      }
    } else {
      const buttons = this.palette().map(({ nativeElement }) => nativeElement);
      (buttons.find((button) => button.ariaPressed === "true") ?? buttons[0])?.focus();
    }
  }

  protected movePaletteFocus(event: KeyboardEvent): void {
    const buttons = this.palette().map(({ nativeElement }) => nativeElement);
    const current = buttons.findIndex((button) => button === this.document.activeElement);
    const targets: Readonly<Record<string, number>> = {
      ArrowRight: (current + 1) % buttons.length,
      ArrowLeft: (current - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    const target = targets[event.key];
    if (target !== undefined) {
      event.preventDefault();
      buttons[target]?.focus();
    }
  }

  private focusAfterRender(): void {
    afterNextRender(() => this.focusContent(), { injector: this.injector });
  }
}
