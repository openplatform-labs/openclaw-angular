import {
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  signal,
  type OnInit,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { NewSessionAttachmentDraft } from "@ui/pages/new-session/attachment-draft.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import {
  createNewSessionComposerTextarea,
  type NewSessionComposerTextarea,
} from "@ui/pages/new-session/composer-textarea.ts";
import { NewSessionModelControl } from "@ui/pages/new-session/model-control.ts";
import { installResizeObserverStub } from "@ui/test-helpers/resize-observer.ts";
import { vi } from "vitest";
import { createNewSessionComposer, type NewSessionComposer } from "../new-session-composer";

/** Test support only. */
@Directive({ selector: "[appTestInput]" })
export class TestInputDirective implements OnInit {
  readonly composer = input.required<NewSessionComposer>({ alias: "appTestInput" });
  readonly #element: HTMLTextAreaElement =
    inject<ElementRef<HTMLTextAreaElement>>(ElementRef).nativeElement;
  readonly #destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.#destroyRef.onDestroy(this.composer().attachInput(this.#element));
  }
}

@Directive({ selector: "[appTestShell]" })
class TestShellDirective implements OnInit {
  readonly composer = input.required<NewSessionComposer>({ alias: "appTestShell" });
  readonly #element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.#destroyRef.onDestroy(this.composer().attachShell(this.#element));
  }
}

const mount: {
  options?: () => NewSessionComposerOptions;
  textarea?: () => NewSessionComposerTextarea;
} = {};

@Component({
  imports: [TestInputDirective, TestShellDirective],
  template: `
    <div class="shell" [appTestShell]="composer">
      @for (key of [composer.inputKey()]; track key) {
        <textarea
          [appTestInput]="composer"
          [disabled]="composer.input().disabled"
          [readOnly]="composer.input().readOnly"
          [placeholder]="composer.input().placeholder"
          [attr.aria-label]="composer.input().ariaLabel"
          [attr.aria-controls]="composer.input().ariaControls"
          [attr.aria-activedescendant]="composer.input().ariaActiveDescendant"
        ></textarea>
      }
      <button
        type="button"
        [disabled]="composer.start().disabled"
        (click)="composer.submit()"
        (pointerdown)="composer.startPressed($event)"
      ></button>
    </div>
  `,
})
class TestComposerComponent {
  readonly composer = createNewSessionComposer({
    options: () => mount.options!(),
    textarea: () => mount.textarea!(),
  });
}

export function composerContext(
  snapshot: Partial<ApplicationGatewaySnapshot> & { client: GatewayBrowserClient | null },
): ApplicationContext {
  // SAFETY: the composer reads only these parts of the context.
  return {
    gateway: {
      snapshot,
      connection: { gatewayUrl: "ws://gateway.test" },
      connectionRevision: 0,
      subscribe: () => () => {},
    },
    agents: { subscribe: () => () => {} },
    config: { current: {}, subscribe: () => () => {} },
    sessions: { state: { result: null }, subscribe: () => () => {} },
    theme: {
      branding: { mascot: "claw" },
      settings: { lobsterPetVisits: true, lobsterPetSounds: false },
      refresh: vi.fn(),
    },
  } as unknown as ApplicationContext;
}

export type ComposerHarness = ReturnType<typeof renderComposer>;

export function renderComposer(
  overrides: Partial<
    Omit<NewSessionComposerOptions, "attachmentDraft" | "modelControl" | "onChange">
  > = {},
) {
  installResizeObserverStub();
  const revision = signal(0);
  const publish = () => revision.update((count) => count + 1);
  const attachmentDraft = new NewSessionAttachmentDraft(publish, () => undefined);
  const composerTextarea = createNewSessionComposerTextarea();
  const modelControl = new NewSessionModelControl(() => undefined);
  const { onInput: observeInput, ...rest } = overrides;
  let current: NewSessionComposerOptions = {
    agentId: "main",
    canSubmit: true,
    context: undefined,
    draftOwnerKey: "draft:one",
    isCatalogTarget: true,
    message: "",
    requiresModifier: false,
    submitting: false,
    onSubmit: () => undefined,
    ...rest,
    attachmentDraft,
    modelControl,
    onChange: publish,
    onInput: (message, mentions) => {
      current = { ...current, message, ...(mentions ? { mentions } : {}) };
      if (mentions) {
        observeInput?.(message, mentions);
      } else {
        observeInput?.(message);
      }
      publish();
    },
  };
  mount.options = () => {
    revision();
    return current;
  };
  mount.textarea = () => composerTextarea;
  const fixture = TestBed.createComponent(TestComposerComponent);
  const settle = () => TestBed.tick();
  settle();
  const root: HTMLElement = fixture.nativeElement;
  const find = <T extends Element>(selector: string): T => {
    const element = root.querySelector<T>(selector);
    if (!element) {
      throw new Error(`Expected ${selector}`);
    }
    return element;
  };
  const textarea = () => find<HTMLTextAreaElement>("textarea");
  const { composer } = fixture.componentInstance;
  const { menus } = composer;
  return {
    composer,
    attachmentDraft,
    composerTextarea,
    root,
    shell: find<HTMLElement>(".shell"),
    start: find<HTMLButtonElement>("button"),
    textarea,
    settle,
    destroy: () => fixture.destroy(),
    current: () => current,
    change: (next: Partial<NewSessionComposerOptions>) => {
      current = { ...current, ...next };
      publish();
      settle();
    },
    type: (value: string, inputType = "insertText") => {
      const field = textarea();
      field.value = value;
      field.setSelectionRange(value.length, value.length);
      field.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType, data: value.at(-1) ?? null }),
      );
      settle();
    },
    key: (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        ...init,
      });
      textarea().dispatchEvent(event);
      settle();
      return event;
    },
    slashNames: () =>
      menus().slash.state.slashMenuOpen
        ? menus().slash.state.slashMenuItems.map(({ name }) => name)
        : [],
    skillNames: () =>
      menus().skill.state.skillMenuOpen
        ? menus().skill.state.skillMenuItems.map(({ name }) => name)
        : [],
  };
}

export function dragEvent(type: string, files: File[] = [], types = ["Files"]): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { files, types, getData: () => "" } });
  return event;
}
