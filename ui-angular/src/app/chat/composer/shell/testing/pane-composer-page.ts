import { ApplicationRef, createComponent, createEnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { APPLICATION_GATEWAY, GatewayService } from "../../../../core/gateway/gateway.service";
import {
  createChatPaneApplication,
  sessionRow,
  settle,
} from "../../../../pages/chat/pane/testing/pane-core-fixture";
import { createChatView } from "../../../../pages/chat/view";
import { testAsyncQuestions } from "../../../../pages/chat/view/testing/async-questions";
import { createPaneComposerEditor } from "../../editor";
import { ChatComposer } from "../composer/chat-composer";
import { createChatComposer } from "../composer/chat-composer-state";

/** Test support only. The composer of a real pane, on a scripted gateway. */
export async function openPaneComposer(
  init: Parameters<typeof createChatPaneApplication>[0] & { readonly scopes?: string[] } = {},
) {
  const { scopes, context, ...options } = init;
  const application = createChatPaneApplication({
    rows: [sessionRow({ status: "done" })],
    agentModel: "openai/gpt-5",
    ...options,
    // A send from a real event asks whether notifications can be offered.
    context: { webPush: { snapshot: { supported: false } }, ...context },
  });
  const { hello } = application.gateway.snapshot;
  if (scopes) {
    application.publish({ hello: hello && { ...hello, auth: { role: "operator", scopes } } });
  }
  const { pane, injector } = application.openChatPane();
  const environment = createEnvironmentInjector(
    [{ provide: APPLICATION_GATEWAY, useValue: application.gateway }, GatewayService],
    injector,
  );
  const composer = injector.runInContext(() =>
    createChatComposer({
      editor: createPaneComposerEditor(pane),
      props: createChatView({
        props: pane.chatProps,
        asyncQuestions: testAsyncQuestions(pane.chatProps),
        composer: pane.core.composer.element,
      }).composerProps,
    }),
  );
  const view = createComponent(ChatComposer, { environmentInjector: environment });
  view.setInput("composer", composer);
  const root: HTMLElement = view.location.nativeElement;
  document.body.append(root);
  TestBed.inject(ApplicationRef).attachView(view.hostView);
  onTestFinished(() => {
    view.destroy();
    root.remove();
  });
  await settle();
  const get = <E extends HTMLElement = HTMLElement>(selector: string): E => {
    const found = document.body.querySelector<E>(selector);
    if (!found) {
      throw new Error(`Nothing matches ${selector}`);
    }
    return found;
  };
  return {
    ...application,
    pane,
    composer,
    root,
    get,
    settle,
    textarea: () => get<HTMLTextAreaElement>("textarea"),
    primary: () => get<HTMLButtonElement>(".chat-desktop-primary-action button"),
    async type(text: string, caret = text.length) {
      const field = get<HTMLTextAreaElement>("textarea");
      field.focus();
      field.value = text;
      field.setSelectionRange(caret, caret);
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
      await settle();
    },
    async press(key: string) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      get("textarea").dispatchEvent(event);
      await settle();
      return event;
    },
  };
}
