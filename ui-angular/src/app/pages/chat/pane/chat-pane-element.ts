import { DestroyRef, inject, untracked, type Provider, type WritableSignal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerChatPane } from "@ui/pages/chat/chat-pane-elements.ts";
import { waitForPrewarmedChatSnapshot } from "@ui/pages/chat/session-snapshot-store.ts";
import {
  CHAT_PANE_TAG,
  type ChatPaneHandle,
  type ChatPaneHostElement,
  type ChatPaneInputs,
  type ChatPaneInputSignals,
} from "../../../chat/contracts/chat-pane";
import { PANE_CORE } from "../../../chat/contracts/pane-core";
import { PANE_PANELS } from "../../../chat/contracts/pane-panels";
import { PANE_SESSION_FEATURES } from "../../../chat/contracts/pane-session-features";
import { PANE_SIDE_REGION } from "../panels";
import { inlineCommandPresentation } from "../platform/chat-inline-command-presentation";
import { resolveChatSnapshotKey } from "../platform/session-message-cache";
import type { ChatPane } from "./create-chat-pane";
import type { PaneStateOptions } from "./pane-options";

type PageMembers = Omit<ChatPaneHostElement, keyof HTMLElement | keyof ChatPaneHandle>;

/**
 * Defines what the page reads, calls and writes on the element of a pane, and registers the pane
 * until the injection context ends. The page modules of ui/src then work with it unchanged.
 */
export function attachChatPaneElement(
  element: HTMLElement,
  pane: Pick<ChatPane, "handle" | "selected" | "state" | "presentation" | PaneSetter>,
  inputs: Pick<ChatPaneInputSignals, "paneId" | "sessionKey" | "routeFace"> & {
    readonly workContextAttachment: WritableSignal<ChatPaneInputs["workContextAttachment"]>;
  },
): void {
  if (element.localName !== CHAT_PANE_TAG) {
    throw new Error(`A chat pane belongs on <${CHAT_PANE_TAG}>, not on <${element.localName}>.`);
  }
  const members: PageMembers = {
    get paneId() {
      return untracked(inputs.paneId);
    },
    get sessionKey() {
      return untracked(inputs.sessionKey);
    },
    get routeFace() {
      return untracked(inputs.routeFace);
    },
    get workContextAttachment() {
      return untracked(inputs.workContextAttachment);
    },
    /** The assistant dock hands it to the chat of the page. */
    set workContextAttachment(value) {
      inputs.workContextAttachment.set(value);
    },
    get active() {
      return untracked(pane.selected);
    },
    set active(value) {
      pane.setActive(value);
    },
    get presented() {
      return untracked(pane.state.presented);
    },
    set presented(value) {
      pane.setPresented(value);
    },
    get visuallyPresented() {
      return untracked(pane.presentation.visuallyPresented);
    },
    set visuallyPresented(value) {
      pane.setVisuallyPresented(value);
    },
  };
  for (const source of [members, pane.handle]) {
    for (const [key, member] of Object.entries(Object.getOwnPropertyDescriptors(source))) {
      Object.defineProperty(element, key, { ...member, configurable: true });
    }
  }
  inject(DestroyRef).onDestroy(registerChatPane(element));
}

type PaneSetter = "setActive" | "setPresented" | "setVisuallyPresented";

/**
 * What a pane has to wait for, so that its first render already shows the stored transcript and
 * commands inline. Undefined when it can be created now.
 */
export function prepareChatPane(
  context: ApplicationContext,
  sessionKey: string,
): Promise<PaneStateOptions["inlineCommands"]> | undefined {
  const { gateway, agents, theme } = context;
  const { client, hello } = gateway.snapshot;
  const { agentsList } = agents.state;
  const snapshot = waitForPrewarmedChatSnapshot(
    resolveChatSnapshotKey(
      { settings: gateway.connection, client, hello, agentsList },
      { sessionKey },
    ),
  );
  if (!snapshot && !theme.settings.chatInlineCommands) {
    return undefined;
  }
  return (async () => {
    try {
      await snapshot;
      return theme.settings.chatInlineCommands
        ? { inlineCommandPresentation: await inlineCommandPresentation() }
        : undefined;
    } catch (error) {
      // The pane opens without them and shows why.
      return { inlineCommandPreparationError: formatUiError(error) };
    }
  })();
}

/** The parts of a pane for the views below it. `pane` runs in an injection context. */
export const provideChatPaneParts = (pane: () => ChatPane): Provider[] => [
  { provide: PANE_CORE, useFactory: () => pane().core },
  { provide: PANE_PANELS, useFactory: () => pane().panels },
  { provide: PANE_SESSION_FEATURES, useFactory: () => pane().features },
  { provide: PANE_SIDE_REGION, useFactory: () => pane().panels.sideRegion },
];
