import { signal } from "@angular/core";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createTemplateSetupComposer } from "./template-setup";

it("replaces the composer of one region until the template has set up the session", () => {
  const chatSubmissions = createChatSubmissions();
  // SAFETY: only these members decide whether the composer is shown.
  const composer = {
    acceptedSessionKey: "agent:main:setup",
    canDisplay: () => true,
    canRecover: () => false,
  } as unknown as CreationComposer;
  const sessionKey = signal("agent:main:setup");
  const ownsComposer = signal(true);
  const injector = createPageInjector([
    { provide: APPLICATION_CONTEXT, useValue: { chatSubmissions } as Partial<ApplicationContext> },
  ]);
  const setup = injector.runInContext(() =>
    createTemplateSetupComposer({ sessionKey, ownsComposer }),
  );
  expect(setup.composer()).toBeUndefined();
  expect(setup.visible()).toBe(false);

  const clear = chatSubmissions.beginCreate({
    creation: { sessionKey: "agent:main:setup", admitted: true },
    message: null,
    composer,
    canDisplay: () => false,
  });
  expect(setup.composer()).toBe(composer);
  expect(setup.visible()).toBe(true);
  ownsComposer.set(false);
  expect(setup.composer()).toBe(composer);
  expect(setup.visible()).toBe(false);
  ownsComposer.set(true);
  sessionKey.set("agent:main:other");
  expect(setup.visible()).toBe(false);
  sessionKey.set("agent:main:setup");
  clear();
  expect(setup.visible()).toBe(false);
});
