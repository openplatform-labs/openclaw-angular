import { signal, type Signal } from "@angular/core";
import type { ChatInputRegion } from "@ui/app/chat-input-owner.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  ChatPaneComposerHandoff,
  discardStateStagedAttachments,
  preparePaneStagedAttachments,
  replacePaneStagedAttachmentGatewayOwner,
  restorePaneStagedAttachments,
  type ChatAttachmentGatewayOwner,
} from "@ui/pages/chat/chat-pane-attachment-handoff.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { retainCreatedIncognitoComposerScope } from "@ui/pages/chat/composer-persistence-state.ts";
import { takeCreatedComposer } from "@ui/pages/new-session/creation-composer-registry.ts";
import type { ChatComposerState } from "../composer-state";

export interface PaneComposerOwner {
  /** The gateway client that owns the uploads of the composer. */
  readonly attachmentOwner: Signal<ChatAttachmentGatewayOwner>;
  /** Loads the draft and the files that the previous pane of this session left. */
  restore(): void;
  /** Lets this pane and its counterpart in the dock pass the draft to each other. */
  connect(): void;
  /**
   * Takes the draft over from the other region, and what the New session page typed for this
   * session. Does nothing while the pane is not selected and shown.
   */
  claim(): void;
  /** Takes the composer of a session that was just created. */
  adoptCreated(): void;
  /** Files from the user need an owner even when none was known at creation. */
  ensureAttachmentOwner(): void;
  changeClient(client: ChatAttachmentGatewayOwner): void;
  /** The files are not wanted any more; `keep` revokes it. */
  discardAttachments(): void;
  keepAttachments(): void;
  /** Passes the composer on, or keeps its files for the next pane of this session. */
  dispose(): void;
}

export function createPaneComposerOwner(options: {
  context: ApplicationContext;
  paneId: string;
  host: ChatPageHost;
  composer: ChatComposerState;
  region: () => ChatInputRegion;
  /** Selected and shown. */
  presented: () => boolean;
}): PaneComposerOwner {
  const { context, paneId, host, composer } = options;
  const { controller } = composer;
  const attachmentOwner = signal<ChatAttachmentGatewayOwner>(context.gateway.snapshot.client);
  const cleanups: (() => void)[] = [];
  let handoff: ChatPaneComposerHandoff | undefined;
  let discarded = false;
  let disposed = false;

  const adoptCreated = () => {
    const cleanup = handoff?.adoptCreatedComposer();
    if (cleanup) {
      cleanups.push(cleanup);
    }
  };

  return {
    attachmentOwner: attachmentOwner.asReadonly(),
    restore() {
      const created = takeCreatedComposer(context, host.sessionKey, attachmentOwner());
      if (created?.incognito) {
        host.selectedChatSessionIncognito = true;
        retainCreatedIncognitoComposerScope(host, created.isCurrent);
      }
      composer.start(() => restorePaneStagedAttachments(context, paneId, host, attachmentOwner()));
    },
    connect() {
      handoff = new ChatPaneComposerHandoff(context, {
        state: () => (disposed ? undefined : host),
        owner: attachmentOwner,
        presentationOwner: () => controller.persistence.presentationOwner,
        region: options.region,
        presented: options.presented,
        pause: () => composer.pause(),
        resume: (restore) => composer.resume(restore),
        takeAttachmentReads: () => controller.takeAttachmentReads(),
        adoptAttachmentReads: (reads) => controller.adoptAttachmentReads(reads),
      });
      host.captureComposerRecoveryOwner = () => handoff?.captureOwner();
    },
    claim() {
      if (options.presented()) {
        handoff?.claim();
        adoptCreated();
      }
    },
    adoptCreated,
    ensureAttachmentOwner: () =>
      attachmentOwner.update((owner) => owner ?? context.gateway.snapshot.client),
    changeClient(client) {
      attachmentOwner.set(
        replacePaneStagedAttachmentGatewayOwner(context, paneId, host, attachmentOwner(), client),
      );
    },
    discardAttachments() {
      discarded = true;
      controller.attachmentReads.abortReads();
      discardStateStagedAttachments(host);
      controller.publish();
    },
    keepAttachments() {
      discarded = false;
    },
    dispose() {
      handoff?.dispose();
      handoff = undefined;
      if (discarded) {
        discardStateStagedAttachments(host);
      } else {
        const { draftRevision, presentationOwner } = controller.persistence;
        preparePaneStagedAttachments(
          context,
          paneId,
          host,
          attachmentOwner(),
          draftRevision,
          presentationOwner,
        );
      }
      disposed = true;
      attachmentOwner.set(null);
      for (const cleanup of cleanups.splice(0)) {
        cleanup();
      }
    },
  };
}
