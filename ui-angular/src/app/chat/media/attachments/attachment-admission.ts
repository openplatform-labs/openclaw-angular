import {
  afterNextRender,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { observeChatAttachmentViewport } from "@ui/pages/chat/components/chat-attachment-viewport.ts";
import type { AttachmentAdmission } from "@ui/pages/chat/components/chat-message-attachment-admission-model.ts";
import type {
  AttachmentItem,
  ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";

export type { AttachmentAdmission };

/** Takes the element that has to come near the viewport. Undefined takes it back. */
export type ObserveElement = (element: Element | undefined) => void;

/**
 * Hands its element to an admission, and takes it back when it goes away or the admission changes:
 *
 *     <button [appObserveElement]="action().observeElement">…</button>
 */
@Directive({ selector: "[appObserveElement]" })
export class ObserveElementDirective {
  readonly appObserveElement = input<ObserveElement>();

  constructor() {
    const element = inject<ElementRef<Element>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const observe = this.appObserveElement();
      untracked(() => observe?.(element));
      onCleanup(() => untracked(() => observe?.(undefined)));
    });
  }
}

/** Files of another connection, account or session are asked for again. */
export function attachmentScope(options: ImageRenderOptions, ...identity: unknown[]): string {
  return JSON.stringify([
    ...identity,
    options.sessionKey,
    options.agentId,
    options.connectionEpoch,
    options.resourceBasePath,
    options.authToken,
    options.policyKey,
  ]);
}

export function attachmentAdmissionScope(
  attachments: readonly AttachmentItem["attachment"][],
  options: ImageRenderOptions,
): string {
  return attachmentScope(
    options,
    attachments.map((attachment) => [attachment.url, attachment.artifactId]),
  );
}

/**
 * Lets a file ask the gateway only when it is near the viewport or gets the focus. Each `scope` has
 * to be admitted anew. `immediate` admits at once. Create it in an injection context.
 *
 * Port of ui/src/pages/chat/components/chat-message-attachment-admission-solid.tsx.
 */
export function createChatAttachmentAdmission(
  scope: () => string,
  immediate: () => boolean = () => false,
): {
  /** Without `observeElement` once it is admitted. */
  readonly admission: Signal<AttachmentAdmission>;
  readonly admitted: Signal<boolean>;
} {
  const active = signal(false);
  let element: Element | undefined;
  const current = computed(() => {
    scope();
    const admitted = signal(immediate());
    let stop: (() => void) | undefined;
    const release = () => {
      stop?.();
      stop = undefined;
    };
    const admit = () => {
      if (untracked(active) && !untracked(admitted)) {
        release();
        admitted.set(true);
      }
    };
    const watch = () => {
      release();
      if (element && untracked(active) && !untracked(admitted)) {
        stop = observeChatAttachmentViewport(element, admit);
      }
    };
    const observeElement: ObserveElement = (next) => {
      element = next;
      watch();
    };
    return { admitted, admit, watch, release, observeElement };
  });
  effect((onCleanup) => {
    const { watch, release } = current();
    if (active()) {
      untracked(watch);
    }
    onCleanup(release);
  });
  afterNextRender(() => active.set(true));
  inject(DestroyRef).onDestroy(() => active.set(false));

  return {
    admitted: computed(() => current().admitted()),
    admission: computed(() => {
      const { admitted, admit, observeElement } = current();
      return admitted() ? { onAdmit: admit } : { observeElement, onAdmit: admit };
    }),
  };
}
