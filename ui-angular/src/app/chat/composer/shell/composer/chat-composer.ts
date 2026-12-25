import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { composerInputHasFocus } from "@ui/lib/composer-input.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import type { PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { Button } from "../../../../shared/ui/button";
import {
  AttachmentPreview,
  AttachmentReadStatus,
  ChatAttachmentInputs,
  ChatComposerPlusMenu,
  ComposerMenusView,
  ComposerPluginPrompt,
  type PlusMenuResourceCatalog,
} from "../../../composer-menus";
import { ChatModelControls, ChatPermissionPicker, ContextNotice } from "../../../model-controls";
import {
  ChatInviteAccess,
  ComposerGoal,
  ComposerProgressSlot,
  ComposerQuestionDock,
  ComposerTaskCardView,
  GoalComposerMode,
} from "../../../questions-approvals";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";
import {
  ComposerDictationStatus,
  ComposerVideoPreview,
  ComposerVoiceAlerts,
  ComposerVoiceControls,
} from "../../../voice/controls";
import { ComposerEditorView, ComposerWidth } from "../../editor";
import { ChatPrimaryActions } from "../actions/chat-primary-actions";
import { ComposerBox, ComposerFrame } from "../frame/composer-frame";
import { ComposerReplyPreview } from "../reply/composer-reply-preview";
import {
  ChatComposerDisabledBanner,
  WorkspaceRemovedBanner,
} from "../status/chat-composer-disabled-banner";
import { ComposerStatusBand } from "../status/composer-status-band";
import { ComposerFallbackIndicator, ComposerNotice } from "../status/fallback-indicator";
import type { ChatComposerView } from "./chat-composer-state";

const queue = lazyComponent(() => import("../queue/chat-queue").then((module) => module.ChatQueue));

/**
 * The composer of a conversation, with everything that stands above it: `createChatComposer`.
 *
 *     <app-chat-composer [composer]="composer">
 *       <app-chat-activity-pills composerActivities … />
 *     </app-chat-composer>
 *
 * Other parts go into its slots, each of them an attribute. Put several nodes into one with
 * `<ng-container ngProjectAs="[composerNotices]">`:
 *
 * - `composerActivities`: the row of activities. On a phone it moves below the notices.
 * - `composerFooter`: approvals, pull requests and the like, first above the composer.
 * - `composerNotices`: `app-composer-status` and other lines, before those of the composer.
 * - `composerRecovery`: messages of an earlier visit that were not sent.
 * - `composerApproval`: the approval on a phone.
 * - `composerApps`: the apps of the session, above the text.
 * - `composerAppContext`: what running apps add to the message, below the reply.
 * - `composerToolbar`: what plugins add beside the plus button.
 * - `composerWelcome`: in place of the text while `memberWelcome` is true.
 *
 * Port of ui/src/pages/chat/components/chat-composer-view.tsx.
 */
@Component({
  selector: "app-chat-composer",
  imports: [
    AttachmentPreview,
    AttachmentReadStatus,
    Button,
    ChatAttachmentInputs,
    ChatComposerDisabledBanner,
    ChatComposerPlusMenu,
    ChatImportBoundary,
    ChatInviteAccess,
    ChatModelControls,
    ChatPermissionPicker,
    ChatPrimaryActions,
    ComposerBox,
    ComposerDictationStatus,
    ComposerEditorView,
    ComposerFallbackIndicator,
    ComposerFrame,
    ComposerGoal,
    ComposerMenusView,
    ComposerNotice,
    ComposerPluginPrompt,
    ComposerProgressSlot,
    ComposerQuestionDock,
    ComposerReplyPreview,
    ComposerStatusBand,
    ComposerTaskCardView,
    ComposerVideoPreview,
    ComposerVoiceAlerts,
    ComposerVoiceControls,
    ComposerWidth,
    ContextNotice,
    GoalComposerMode,
    NgTemplateOutlet,
    TranslatePipe,
    WorkspaceRemovedBanner,
  ],
  templateUrl: "./chat-composer.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposer {
  readonly composer = input.required<ChatComposerView>();
  /** The apps of the session whose resources can be attached. */
  readonly resourceCatalog = input<PlusMenuResourceCatalog>();
  /** What plugins add. On a phone it stands in the plus menu, and `composerToolbar` stays empty. */
  readonly pluginActions = input<readonly PluginActionItem[]>();

  protected readonly input = computed(() => this.composer().place() === "input");
  protected readonly queueView = queue;
  protected readonly queueInputs = computed(() => {
    const controls = this.composer().queue();
    return controls && { controls };
  });

  private readonly frame = viewChild.required(ComposerFrame);
  private readonly box = viewChild(ComposerBox);
  private readonly float = viewChild.required<ElementRef<HTMLElement>>("float");
  private readonly context = viewChild.required<ElementRef<HTMLElement>>("context");

  constructor() {
    const waiting = computed(() => this.queueInputs() !== undefined);
    effect(() => {
      if (waiting()) {
        untracked(queue.load);
      }
    });

    const boxElement = computed(() => this.box()?.element ?? null);
    afterRenderEffect((onCleanup) => {
      const { editor, phone } = this.composer();
      const context = this.context().nativeElement;
      const shell = this.frame().element;
      untracked(() => {
        const releases = [
          editor.registerContextElement(context),
          phone.attach({ shell, box: boxElement }),
        ];
        onCleanup(() => releases.forEach((release) => release()));
      });
    });

    // Whoever gave these reads them once, when the composer appears.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { onComposerShellRef, onComposerFloatRef } = this.composer().props();
      const releases = [
        onComposerShellRef?.(this.frame().element),
        onComposerFloatRef?.(this.float().nativeElement),
      ];
      destroyRef.onDestroy(() => releases.forEach((release) => release?.()));
    });
  }

  protected follow(event: MouseEvent, navigate: () => void): void {
    handleNavigationClick(event, navigate);
  }

  /** The buttons that put a recovered text back must not take the caret out of the text. */
  protected keepFocus(event: MouseEvent): void {
    const { textarea } = this.composer().editor.options.composer.element;
    if (event.button === 0 && composerInputHasFocus(textarea)) {
      event.preventDefault();
    }
  }

  protected changeInvitations(mentions: readonly HumanMention[]): void {
    const { editor, menus } = this.composer();
    menus.changeInvitations(mentions);
    editor.options.composer.element.focus();
  }
}
