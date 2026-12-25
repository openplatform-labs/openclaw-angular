import { runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY, GatewayService } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { createCardsContext } from "../../../../shared/cards/testing/cards-context";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { renderView } from "../../../questions-approvals/testing/view-page";
import { ChatComposer } from "../composer/chat-composer";
import {
  createComposerFixture,
  type ComposerFixture,
  type ComposerFixtureOptions,
} from "./composer-fixture";

/** What jsdom lacks for a composer. Call it at the top of a spec file. */
export function prepareJsdomForComposer(): void {
  prepareJsdomForPopovers();
  Element.prototype.scrollTo ??= () => undefined;
  Object.assign(HTMLMediaElement.prototype, {
    play: () => Promise.resolve(),
    pause: () => undefined,
    load: () => undefined,
  });
  for (const name of ["getClientRects", "getBoundingClientRect"] as const) {
    if (!(name in Range.prototype)) {
      Object.defineProperty(Range.prototype, name, {
        configurable: true,
        value: () => (name === "getClientRects" ? [] : new DOMRect()),
      });
    }
  }
}

let provided = false;

/** Provides an application on a gateway that never answers, once for each test. */
export function provideComposerApplication(app = createCardsContext()) {
  if (provided) {
    return;
  }
  provided = true;
  onTestFinished(() => void (provided = false));
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: app.context },
      { provide: APPLICATION_GATEWAY, useValue: app.gateway },
      GatewayService,
    ],
  });
}

export type ComposerPage = Awaited<ReturnType<typeof renderComposer>>;

/** Test support only. A whole composer on screen. */
export async function renderComposer(options: ComposerFixtureOptions = {}) {
  provideComposerApplication();
  const state = runInInjectionContext(createPageInjector(), () => createComposerFixture(options));
  const page = await renderView(ChatComposer, { composer: state.composer });
  const textarea = () => page.get<HTMLTextAreaElement>("textarea");
  return {
    ...page,
    state,
    textarea,
    async patch(props: Parameters<ComposerFixture["update"]>[0]) {
      state.update(props);
      await page.settle();
    },
    primary: () =>
      page.get<HTMLButtonElement>(
        ".chat-desktop-primary-action .chat-send-btn, .chat-desktop-primary-action button",
      ),
    press(key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...init,
      });
      textarea().dispatchEvent(event);
      return event;
    },
    type(text: string) {
      const field = textarea();
      field.value = text;
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    },
    pointer(target: EventTarget, type: string, init: MouseEventInit = {}) {
      const event = type.startsWith("pointer")
        ? new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, ...init })
        : new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
      target.dispatchEvent(event);
      return event;
    },
  };
}
