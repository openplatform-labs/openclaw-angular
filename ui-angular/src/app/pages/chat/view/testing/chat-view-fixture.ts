import { computed, signal } from "@angular/core";
import { onTestFinished } from "vitest";
import type { PaneChatProps } from "../../pane";
import {
  createChatPaneApplication,
  sessionRow,
  settle,
  type OpenedChatPane,
} from "../../pane/testing/pane-core-fixture";
import type { ChatNoticeProps } from "../chat-notices";
import { createChatView, type ChatView } from "../create-chat-view";
import { testAsyncQuestions } from "./async-questions";

/** Test support only. */
export { SESSION_ID, SESSION_KEY, sessionRow, settle } from "../../pane/testing/pane-core-fixture";

export type ShownProps = Partial<PaneChatProps>;

type Init = NonNullable<Parameters<typeof createChatPaneApplication>[0]>;

export type OpenedChatView = OpenedChatPane & {
  view: ChatView;
  /** Shows other values than the pane gives. They replace the ones of the call before. */
  show(overrides: ShownProps): void;
  /** The elements that the view would draw, registered with it. */
  mount(): {
    section: HTMLElement;
    transcript: HTMLDivElement;
    composer: HTMLTextAreaElement;
    footer: HTMLElement;
    frame: HTMLElement;
  };
};

/** What the pane gives, with other values for some of it. Getters stay getters. */
function withOverrides(base: PaneChatProps, overrides: ShownProps): PaneChatProps {
  const props: PaneChatProps = Object.create(null, {
    ...Object.getOwnPropertyDescriptors(base),
    ...Object.getOwnPropertyDescriptors(overrides),
  });
  return props;
}

/** The view of a real pane on a scripted gateway. */
export async function openChatView(
  overrides: ShownProps = {},
  init: Init = {},
): Promise<OpenedChatView> {
  const application = createChatPaneApplication({
    rows: [sessionRow({ status: "done" })],
    ...init,
  });
  const page = application.openChatPane();
  const shown = signal(overrides);
  const props = computed(() => withOverrides(page.pane.chatProps(), shown()));
  const view = page.injector.runInContext(() =>
    createChatView({
      props,
      asyncQuestions: testAsyncQuestions(props),
      composer: page.core.composer.element,
    }),
  );
  await settle();

  const mount = () => {
    const section = document.createElement("section");
    const frame = document.createElement("div");
    const transcript = document.createElement("div");
    const footer = document.createElement("div");
    const composer = document.createElement("textarea");
    transcript.setAttribute("role", "log");
    transcript.tabIndex = 0;
    footer.append(composer);
    frame.append(transcript, footer);
    section.append(frame);
    page.element.append(section);
    section.addEventListener("click", view.interactions.onClick);
    section.addEventListener("keydown", view.interactions.onKeydown);
    frame.addEventListener("blur", view.history.releaseFrame);
    for (const release of [
      view.elements.transcript.bind(transcript),
      view.elements.footer.bind(footer),
      view.elements.frame.bind(frame),
      page.core.composer.element.attach(composer),
    ]) {
      onTestFinished(release);
    }
    return { section, transcript, composer, footer, frame };
  };
  return { ...page, view, show: (next) => shown.set(next), mount };
}

export const noticeProps = (overrides: Partial<ChatNoticeProps> = {}): ChatNoticeProps => ({
  diskSpace: undefined,
  workerRuntimeInstall: undefined,
  error: null,
  errorDetail: undefined,
  onDismissError: () => {},
  providerPolicyNotice: null,
  runError: null,
  messages: [],
  disabledBanner: undefined,
  workspaceConflict: undefined,
  onDismissWorkspaceConflict: undefined,
  placementStartup: null,
  connected: true,
  onRetrySessionPlacementStartup: undefined,
  onDiscardSessionPlacementStartup: undefined,
  participantApproval: null,
  ...overrides,
});
