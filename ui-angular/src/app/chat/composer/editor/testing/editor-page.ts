import {
  Component,
  computed,
  input,
  runInInjectionContext,
  signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { EditorView } from "@codemirror/view";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { readComposerEditor } from "@ui/lib/composer-input.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import {
  createChatComposerState,
  createChatGoalState,
  type ComposerDictationSnapshot,
} from "../../../../pages/chat/composer-state";
import { createComposerHost } from "../../../../pages/chat/composer-state/testing/chat-pane";
import { stubStorage } from "../../../../pages/chat/composer-state/testing/composer-page";
import { ComposerEditorView } from "../composer-editor";
import type { ComposerEditorProps } from "../composer-editor-options";
import { createComposerEditor, type ComposerEditor } from "../composer-editor-state";
import type { ComposerListbox, ComposerMenus } from "../composer-menus";

@Component({
  imports: [ComposerEditorView],
  template: `
    <div class="agent-chat__input">
      <openclaw-composer-editor [editor]="editor()" [disabledReasonId]="reasonId()" />
    </div>
  `,
})
class EditorPage {
  readonly editor = input.required<ComposerEditor>();
  readonly reasonId = input<string>();
}

const IDLE: ComposerDictationSnapshot = {
  active: false,
  connecting: false,
  finalizing: false,
  transcribing: false,
  recordingAudio: false,
  locksComposer: false,
  transcript: "",
  inputLevel: undefined,
  error: null,
  recoveredInsertOffered: false,
  canInsertRecovered: false,
};

const CHIPS = ".chat-composer-mention, .chat-composer-skill, .chat-composer-editor .session-label";

/** jsdom has no layout. The editor of the chips measures its text after each change. */
export function stubTextLayout() {
  const missing = (["getClientRects", "getBoundingClientRect"] as const).filter(
    (name) => !(name in Range.prototype),
  );
  for (const name of missing) {
    Object.defineProperty(Range.prototype, name, {
      configurable: true,
      value: () => (name === "getClientRects" ? [] : new DOMRect()),
    });
  }
  return () => missing.forEach((name) => Reflect.deleteProperty(Range.prototype, name));
}

/** Menus that do nothing until a test says what they answer. */
export function createTestMenus() {
  const listbox = signal<ComposerListbox | null>(null);
  const blocksSubmit = signal(false);
  const inserting = signal(false);
  const ownsEscape = signal(false);
  const calls = {
    inlineKeydown: vi.fn<ComposerMenus["inlineKeydown"]>(() => false),
    commandKeydown: vi.fn<ComposerMenus["commandKeydown"]>(() => false),
    beforeInput: vi.fn<ComposerMenus["beforeInput"]>(),
    keyup: vi.fn<ComposerMenus["keyup"]>(),
    update: vi.fn<ComposerMenus["update"]>(),
    close: vi.fn<ComposerMenus["close"]>(),
    reset: vi.fn<ComposerMenus["reset"]>(),
  };
  return { listbox, blocksSubmit, inserting, ownsEscape, ...calls };
}

/** Test support only. A chat composer editor on screen, over the real state of its draft. */
export function createEditorPage(
  options: Parameters<typeof createComposerHost>[0] & {
    props?: Partial<ComposerEditorProps>;
    draft?: string;
    mentions?: readonly HumanMention[];
  } = {},
) {
  const { props: overrides, draft = "", mentions, ...hostOptions } = options;
  stubStorage();
  const restoreTextLayout = stubTextLayout();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const page = createComposerHost(hostOptions);
  const state: ChatPageHost = page.host;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: page.gateway },
      {
        provide: APPLICATION_CONTEXT,
        useValue: { gateway: page.gateway, sessions: state.sessions },
      },
    ],
  });
  const injector = createPageInjector();
  const composer = runInInjectionContext(injector, () => createChatComposerState(state));
  if (draft) {
    composer.setDraft(draft, mentions);
  }
  const onSend = vi.fn<ComposerEditorProps["onSend"]>();
  const onTypingChange = vi.fn<NonNullable<ComposerEditorProps["onTypingChange"]>>();
  const props: WritableSignal<ComposerEditorProps> = signal({
    sessionKey: state.sessionKey,
    connected: true,
    canSend: true,
    disabledReason: null,
    assistantName: "Molty",
    queue: [],
    sending: false,
    onSend,
    onTypingChange,
    sessions: null,
    modelCatalog: [],
    modelSwitching: false,
    ...overrides,
  });
  const dictation = signal<ComposerDictationSnapshot>(IDLE);
  const queuedSubmit = signal<string | null>(null);
  const scope = signal(state.sessionKey);
  const { goal, editor } = runInInjectionContext(injector, () => {
    const goals = createChatGoalState({
      state,
      composer,
      nativeConversation: () => true,
      canSend: () => props().canSend,
    });
    return {
      goal: goals,
      editor: createComposerEditor({
        props,
        composer,
        goal: goals,
        dictation: { snapshot: dictation },
        paneId: computed(() => "pane"),
        scopeKey: scope,
        basePath: "",
        handoff: { queuedSubmit, clearQueuedSubmit: () => queuedSubmit.set(null) },
      }),
    };
  });
  const fixture = TestBed.createComponent(EditorPage);
  fixture.componentRef.setInput("editor", editor);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  const settle = () => fixture.detectChanges();
  let open = true;
  const close = () => {
    if (open) {
      open = false;
      fixture.destroy();
      injector.destroy();
      root.remove();
    }
  };
  onTestFinished(() => {
    close();
    restoreTextLayout();
    vi.unstubAllGlobals();
  });
  settle();
  const textarea = () => root.querySelector("textarea")!;
  textarea().focus();

  const patch = (next: Partial<ComposerEditorProps>) => {
    props.update((current) => ({ ...current, ...next }));
    settle();
  };
  const key = (name: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", {
      key: name,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    textarea().dispatchEvent(event);
    settle();
    return event;
  };
  /** What a browser does for one edit: beforeinput, the change unless prevented, and input. */
  const edit = (
    inputType: string,
    data: string | null = null,
    init: InputEventInit & { range?: readonly [number, number] } = {},
  ) => {
    const { range, ...eventInit } = init;
    const field = textarea();
    const before = new InputEvent("beforeinput", {
      inputType,
      data,
      bubbles: true,
      cancelable: true,
      ...eventInit,
    });
    if (field.dispatchEvent(before)) {
      let { selectionStart: start, selectionEnd: end } = field;
      if (range) {
        [start, end] = range;
      } else if (start === end && inputType === "deleteContentBackward") {
        start = Math.max(0, start - 1);
      } else if (start === end && inputType === "deleteContentForward") {
        end += 1;
      }
      field.setRangeText(data ?? "", start, end, "end");
      field.dispatchEvent(
        new InputEvent("input", { inputType, data, bubbles: true, ...eventInit }),
      );
    }
    settle();
    return before;
  };
  return {
    ...page,
    state,
    composer,
    goal,
    editor,
    props,
    patch,
    onSend,
    onTypingChange,
    dictation,
    IDLE,
    queuedSubmit,
    scope,
    fixture,
    root,
    settle,
    close,
    textarea,
    key,
    edit,
    type: (text: string) => {
      for (const character of text) {
        edit("insertText", character);
      }
    },
    /** Replaces the whole text in one input event. */
    fill: (text: string) => {
      textarea().select();
      edit("insertText", text);
    },
    caret: (start: number, end = start) => {
      textarea().setSelectionRange(start, end);
      document.dispatchEvent(new Event("selectionchange"));
      settle();
    },
    compose: (type: "compositionstart" | "compositionend", data = "") => {
      const event = new CompositionEvent(type, { bubbles: true, data });
      textarea().dispatchEvent(event);
      settle();
      return event;
    },
    addMenus: () => {
      const menus = createTestMenus();
      const release = editor.registerMenus(menus);
      settle();
      return { ...menus, release };
    },
    chips: () => [...root.querySelectorAll(CHIPS)].map(({ textContent }) => textContent),
    /** The editor of the chips, once it is loaded. */
    chipEditor: () =>
      vi.waitFor(() => {
        const editor = readComposerEditor(textarea());
        const view = editor && EditorView.findFromDOM(editor.element);
        if (!view) {
          throw new Error("The editor of the chips is not there.");
        }
        return view;
      }),
    placeholder: () =>
      root.querySelector(".agent-chat__composer-placeholder")?.textContent?.trim() ?? "",
  };
}

export type TestEditorPage = ReturnType<typeof createEditorPage>;
