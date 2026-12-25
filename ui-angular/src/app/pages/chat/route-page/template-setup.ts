import { computed, inject, type Signal } from "@angular/core";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import type { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

export type TemplateSetupComposer = {
  /**
   * Set while a template still prepares its session. This composer collects messages then, and the
   * pane must not show its own.
   */
  readonly composer: Signal<CreationComposer | undefined>;
  /** Only one region of the page shows the composer. */
  readonly visible: Signal<boolean>;
};

/** Source: ui/src/pages/chat/template-setup-composer.tsx. For the composer area of a pane. */
export function createTemplateSetupComposer(chat: {
  readonly sessionKey: Signal<string>;
  readonly ownsComposer: Signal<boolean>;
}): TemplateSetupComposer {
  const creations = projectSource(inject(APPLICATION_CONTEXT).chatSubmissions, {
    read: (owner) => owner,
    subscribe: (owner, notify) => owner.subscribeCreate(notify),
    equality: "revision",
  });
  const composer = computed(() => creations.read().readSessionSetupComposer(chat.sessionKey()));
  return {
    composer,
    visible: computed(() => composer() !== undefined && chat.ownsComposer()),
  };
}
