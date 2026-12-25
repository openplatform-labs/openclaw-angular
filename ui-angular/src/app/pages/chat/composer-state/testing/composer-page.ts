import { runInInjectionContext, type EnvironmentProviders } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ToastEntry } from "@ui/lib/toast.ts";
import { onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ToastService } from "../../../../core/toasts/toast.service";
import { memoryStorage } from "../../send-engine/testing/chat-send-host";
import { createChatComposerState } from "../chat-composer-state";
import { createComposerHost } from "./chat-pane";

/** Test support only. Empty browser storage for one test. */
export function stubStorage() {
  const session = memoryStorage();
  vi.stubGlobal("sessionStorage", session);
  vi.stubGlobal("localStorage", memoryStorage());
  onTestFinished(() => void vi.unstubAllGlobals());
  return session;
}

/** A page state with its composer and an attached, focused textarea. */
export function createComposerPage(
  options: Parameters<typeof createComposerHost>[0] & {
    context?: Partial<ApplicationContext>;
    providers?: EnvironmentProviders[];
  } = {},
) {
  const { context, providers = [], ...hostOptions } = options;
  const host = createComposerHost(hostOptions);
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: host.gateway },
      {
        provide: APPLICATION_CONTEXT,
        useValue: { gateway: host.gateway, sessions: host.host.sessions, ...context },
      },
      ...providers,
    ],
  });
  const injector = createPageInjector();
  const composer = runInInjectionContext(injector, () => createChatComposerState(host.host));
  const textarea = document.createElement("textarea");
  document.body.append(textarea);
  textarea.focus();
  const detach = composer.element.attach(textarea);
  let open = true;
  /** Leaves the page. The end of the test does it too. */
  const leave = () => {
    if (open) {
      open = false;
      injector.destroy();
      textarea.remove();
    }
  };
  onTestFinished(leave);
  TestBed.tick();

  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, cancelable: true, ...init });
    let used = false;
    textarea.addEventListener("keydown", (target) => (used = composer.historyKey(target)), {
      once: true,
    });
    textarea.dispatchEvent(event);
    TestBed.tick();
    return { used, prevented: event.defaultPrevented };
  };
  /** Changes the text as typing does, up to the component's input handler. */
  const type = (text: string) => {
    textarea.value = text;
    composer.setDraft(text);
    TestBed.tick();
  };
  return { ...host, state: host.host, composer, injector, textarea, detach, leave, press, type };
}

/** Shows toasts to the test. jsdom has no popovers. */
export function toastRecorder(): () => ToastEntry["options"][] {
  Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
  const toasts = TestBed.inject(ToastService);
  const element = document.createElement("openclaw-toast-host");
  document.body.append(element);
  TestBed.runInInjectionContext(() => toasts.connectHost(element));
  onTestFinished(() => {
    toasts.dismissAll();
    element.remove();
    Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
    Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
  });
  return () => toasts.entries().map(({ options }) => options);
}
