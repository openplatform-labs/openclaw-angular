import {
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  runInInjectionContext,
} from "@angular/core";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { createReferenceComposerBinding } from "@ui/lib/reactive/composer-editor.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

/** Connects a textarea. The result releases it. */
export type ComposerChips = (
  textarea: HTMLTextAreaElement,
  getMentions: () => readonly HumanMention[],
  avatarUrls?: ReadonlyMap<string, string>,
) => () => void;

const injectors = new WeakMap<HTMLTextAreaElement, EnvironmentInjector>();

/** Where the pictures of the people in this textarea are created. */
export function chipInjector(textarea: HTMLTextAreaElement): EnvironmentInjector {
  const injector = injectors.get(textarea);
  if (!injector) {
    throw new Error("This textarea is not connected through injectComposerChips.");
  }
  return injector;
}

/**
 * Shows the people, the skills and the links to sessions in a textarea as chips. Their editor is
 * loaded when the text has the first of them; until then, and when it cannot be loaded, the
 * textarea stays as it is. Its attribute `data-composer-mentions` must change with the people.
 * Call this in an injection context, and connect the textarea before your own listeners.
 */
export function injectComposerChips(): ComposerChips {
  const parent = inject(EnvironmentInjector);
  const context = inject(APPLICATION_CONTEXT, { optional: true });
  const providers = context ? [{ provide: APPLICATION_CONTEXT, useValue: context }] : [];
  return (textarea, getMentions, avatarUrls) => {
    const injector = createEnvironmentInjector(providers, parent);
    injectors.set(textarea, injector);
    runInInjectionContext(injector, () => createReferenceComposerBinding(getMentions, avatarUrls))(
      textarea,
    );
    return () => injector.destroy();
  };
}
