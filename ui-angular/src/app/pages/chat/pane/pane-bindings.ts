import { DestroyRef, effect, inject, signal, untracked, type Signal } from "@angular/core";
import { chatInputOwnerForContext } from "@ui/app/chat-input-owner.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { sessionParticipationBlocked } from "@ui/app/operator-access.ts";
import { BROWSER_ANNOTATION_EVENT } from "@ui/components/browser/browser-annotation-event.ts";
import {
  COMMAND_PALETTE_TARGET_EVENT,
  type CommandPaletteTargetDetail,
} from "@ui/components/command-palette-contract.ts";
import { hasModalSurface } from "@ui/components/overlay-registry.ts";
import type { ChatSelectionAnnotation } from "@ui/lib/chat/chat-types.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  focusBrowserAnnotationComposerAfterUpdate,
  receiveBrowserAnnotation,
} from "@ui/pages/chat/chat-pane-browser-annotation.ts";
import {
  chatEditorHasFocus,
  focusChatComposerFromKeydown,
  stopChatRunFromEscape,
} from "@ui/pages/chat/chat-pane-shared.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { resolveChatAttachmentLimits } from "@ui/pages/chat/components/chat-attachment-admission.ts";
import { stageChatSelectionComment } from "@ui/pages/chat/components/chat-selection-attachment.ts";
import type { ChatPaneInputSignals } from "../../../chat/contracts/chat-pane";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { PaneSessionFeatures } from "../../../chat/contracts/pane-session-features";
import type { PanePresentation } from "./pane-presentation";
import type { PaneState } from "./pane-state";

/** What the composer view answers while it is mounted. */
export type PaneComposerView = {
  /** A menu or a dictation is open, so Escape closes that and does not stop the run. */
  ownsEscape(): boolean;
};

export interface PaneBindings {
  /** Returns the function that takes it back. */
  registerComposerView(view: PaneComposerView): () => void;
  /** False when the pane is not active or its composer cannot take focus. */
  focusComposer(): boolean;
  /** Attaches a comment on selected text. False when it was not added. */
  stageSelectionComment(annotation: ChatSelectionAnnotation): boolean;
  /** Attaches the page that the assistant was opened from, once per link. */
  adoptWorkContext(): void;
}

const adoptedWorkContexts = new WeakSet<object>();

/**
 * Keyboard, focus and the messages of other parts of the application that end in the composer.
 * Port of those members of ui/src/pages/chat/chat-pane-lifecycle.ts.
 */
export function createPaneBindings(options: {
  context: ApplicationContext;
  element: HTMLElement;
  inputs: Pick<
    ChatPaneInputSignals,
    "paneId" | "inputRegion" | "onFocusPane" | "workContextAttachment"
  >;
  state: PaneState;
  selected: Signal<boolean>;
  presentation: Pick<PanePresentation, "awaitDomCommit">;
  panels: Pick<PanePanels, "handlePanelShortcut">;
  features: Pick<PaneSessionFeatures, "handleArchiveSessionShortcut">;
  /** Stops the run that is on screen. Undefined while there is nothing to stop. */
  stopRun: () => (() => void) | undefined;
}): PaneBindings {
  const { context, element, inputs, panels, features } = options;
  const { host, composer, active, presented, alive, attachments } = options.state;
  const composerView = signal<PaneComposerView | null>(null);
  const textarea = () => composer.element.textarea;
  const isActive = () => alive() && untracked(active) && untracked(presented);

  const focusComposer = () => {
    const input = textarea();
    return Boolean(untracked(active) && input?.isConnected) && composer.element.focus();
  };

  const claimInput = () =>
    untracked(() => {
      chatInputOwnerForContext(context).claim(inputs.inputRegion());
      inputs.onFocusPane()?.(inputs.paneId());
    });
  const handleKeydown = (event: KeyboardEvent) => {
    if (
      !isActive() ||
      event.defaultPrevented ||
      hasModalSurface(element.ownerDocument) ||
      features.handleArchiveSessionShortcut(event) ||
      panels.handlePanelShortcut(event)
    ) {
      return;
    }
    focusChatComposerFromKeydown(element, event, textarea(), { allowPaste: true });
  };
  const stopFromEscape = () => {
    const view = untracked(composerView);
    if (
      !view ||
      view.ownsEscape() ||
      untracked(composer.replyTarget) ||
      untracked(composer.element.composing)
    ) {
      return false;
    }
    const stop = untracked(options.stopRun);
    stop?.();
    return stop !== undefined;
  };

  const receiveAnnotation = (event: Event) => {
    const { controller } = composer;
    const added = receiveBrowserAnnotation(
      host,
      isActive(),
      event,
      controller.attachmentReads.pendingBytes(resolveChatAttachmentLimits(host.hello?.policy)),
      controller.attachmentControls().onAttachmentsChange,
    );
    if (added) {
      attachments.ensureAttachmentOwner();
      focusBrowserAnnotationComposerAfterUpdate({
        composer: textarea,
        updateComplete: options.presentation.awaitDomCommit(),
      });
    }
  };

  const adoptWorkContext = () => {
    const workContext = untracked(inputs.workContextAttachment);
    if (
      !workContext ||
      !alive() ||
      !untracked(options.selected) ||
      !untracked(presented) ||
      adoptedWorkContexts.has(workContext)
    ) {
      return;
    }
    adoptedWorkContexts.add(workContext);
    void (async () => {
      await composer.controller.persistence.restoring;
      const { createChatWorkContextAttachment } =
        await import("@ui/pages/chat/components/chat-work-context-attachment.ts");
      if (!alive() || untracked(inputs.workContextAttachment) !== workContext) {
        adoptedWorkContexts.delete(workContext);
        return;
      }
      attachments.ensureAttachmentOwner();
      composer.setAttachments([
        ...host.chatAttachments.filter((attachment) => !attachment.workContext),
        createChatWorkContextAttachment(workContext),
      ]);
      if (workContext.focusComposer && untracked(presented) && !chatEditorHasFocus(element)) {
        focusComposer();
      }
    })();
  };

  const announcePaletteTarget = (onSlashCommand: CommandPaletteTargetDetail["onSlashCommand"]) =>
    element.dispatchEvent(
      new CustomEvent<CommandPaletteTargetDetail>(COMMAND_PALETTE_TARGET_EVENT, {
        bubbles: true,
        composed: true,
        detail: { owner: element, onSlashCommand },
      }),
    );
  const takeSlashCommand = (command: string) =>
    host.handleChatDraftChange(command.endsWith(" ") ? command : `${command} `);

  // Drafts of the native application and commands of the palette go to one pane.
  effect((onCleanup) => {
    if (!active() || !presented()) {
      return;
    }
    untracked(() => {
      announcePaletteTarget(takeSlashCommand);
      const stopDrafts = context.nativeChatDrafts.subscribe((draft) => {
        if (isActive()) {
          host.handleChatDraftChange(draft, []);
        }
      });
      onCleanup(() => {
        stopDrafts();
        announcePaletteTarget(null);
      });
    });
  });

  const stops = [
    listen(element, "pointerdown", claimInput),
    listen(element, "focusin", claimInput),
    // In the capture phase, so that a panel cannot take a shortcut of the pane.
    listen(document, "keydown", handleKeydown, true),
    listen(window, "keydown", (event) => {
      if (isActive()) {
        stopChatRunFromEscape(element, event, stopFromEscape);
      }
    }),
    listen(window, BROWSER_ANNOTATION_EVENT, receiveAnnotation),
  ];
  inject(DestroyRef).onDestroy(() => {
    for (const stop of stops) {
      stop();
    }
  });

  return {
    registerComposerView(view) {
      composerView.set(view);
      return () => composerView.update((current) => (current === view ? null : current));
    },
    focusComposer,
    stageSelectionComment(annotation) {
      const session = selectedChatSessionRow(host);
      return (
        alive() &&
        !(session && sessionParticipationBlocked(session)) &&
        stageChatSelectionComment(
          { ...annotation, destinationSessionKey: host.sessionKey },
          composer.controller.attachmentControls(),
        )
      );
    },
    adoptWorkContext,
  };
}
