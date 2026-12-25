import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  createEnvironmentInjector,
  DestroyRef,
  effect,
  type ElementRef,
  EnvironmentInjector,
  inject,
  runInInjectionContext,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient, GatewayEventFrame } from "@ui/api/gateway.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import {
  buildFallbackSlashCommands,
  replaceSlashCommands,
  SLASH_COMMANDS,
  type SlashCommandDef,
} from "@ui/lib/chat/commands.ts";
import {
  focusComposerInput,
  readComposerEditor,
  selectComposerInput,
} from "@ui/lib/composer-input.ts";
import { setAvatarGatewayOrigin } from "@ui/lib/identity-avatar-context.ts";
import { NewSessionAttachmentDraft } from "@ui/pages/new-session/attachment-draft.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";
import { createNewSessionComposerTextarea } from "@ui/pages/new-session/composer-textarea.ts";
import { NewSessionModelControl } from "@ui/pages/new-session/model-control.ts";
import { ComposerMenusView, createComposerMenus } from "../../app/chat/composer-menus/menus";
import {
  ComposerEditorView,
  createComposerEditor,
  injectComposerChips,
  type ComposerEditorDraft,
  type ComposerEditorProps,
} from "../../app/chat/composer/editor";
import type { ComposerDictationSnapshot } from "../../app/pages/chat/composer-state/composer-dictation-state";
import { ComposerElement } from "../../app/pages/chat/composer-state/composer-element";
import { createNewSessionComposer } from "../../app/pages/new-session/composer/new-session-composer";
import { GalleryState } from "../gallery-state";

const nothing = () => undefined;

const PEOPLE: UsersMentionableResult = {
  users: [
    { profileId: "alex", displayName: "Alex", online: true },
    { profileId: "bea", displayName: "Bea", online: true },
    { profileId: "bob", displayName: "Bob", online: true },
  ],
  truncated: false,
};
const LONG_NAME = "@Alexandra Beatriz de Albuquerque Monteiro-Silva";
const PLAN = "[Release plan](/chat?session=agent%3Amain%3Arelease)";

const skill = (name: string, skillDisplayName: string): SlashCommandDef => ({
  key: name,
  name,
  description: skillDisplayName,
  source: "skill",
  skillReferenceable: true,
  skillDisplayName,
});
const installSkills = (skills: readonly (readonly [name: string, label: string])[]) =>
  replaceSlashCommands([
    ...buildFallbackSlashCommands(),
    ...skills.map(([name, label]) => skill(name, label)),
  ]);

/** Finds the people of a text by their labels, in this order. */
function people(text: string, ...labels: readonly (readonly [id: string, label: string])[]) {
  let from = 0;
  return labels.map(([profileId, label]): HumanMention => {
    const start = text.indexOf(label, from);
    from = start + label.length;
    return { profileId, start, end: from };
  });
}

/** Pictures without a gateway. Someone whose profile has "plain" in it has none. */
function servePictures(): () => void {
  const { fetch } = globalThis;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (!url.pathname.startsWith("/api/users/")) {
      return fetch(input, init);
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#7a9cc6";
    context.fillRect(0, 0, 48, 48);
    context.fillStyle = "#1f3044";
    context.beginPath();
    context.arc(24, 19, 8, 0, 7);
    context.arc(24, 48, 17, 0, 7);
    context.fill();
    const picture = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
    return new Response(picture, { headers: { "content-type": "image/png" } });
  };
  return () => (globalThis.fetch = fetch);
}

const pictureOf = (profileId: string) => `/api/users/${profileId}/avatar`;
const PICTURES = new Map(["alex", "bea"].map((id) => [id, pictureOf(id)]));

const ALEX: HumanMention = { profileId: "alex", start: 0, end: 5 };

let answered: ((event: GatewayEventFrame) => void) | undefined;
const PREDICTION: Partial<ComposerEditorProps> = {
  // SAFETY: the prediction only sends this one request.
  gatewayClient: {
    request: async () => ({ text: "Ask Alex for the numbers of the last release." }),
  } as unknown as GatewayBrowserClient,
  composerPredictions: {
    enabled: true,
    active: true,
    gateway: {
      subscribeEvents: (listener) => {
        answered = listener;
        return nothing;
      },
    },
  },
};

type FixtureOptions = {
  readonly text?: string;
  readonly mentions?: readonly HumanMention[];
  readonly props?: Partial<ComposerEditorProps>;
  readonly dictation?: boolean;
  readonly pictures?: ReadonlyMap<string, string>;
};

let count = 0;

/** The composer of a chat with its menus, and without a page behind it. */
function createChat({ text = "", mentions: selected = [], ...options }: FixtureOptions = {}) {
  const id = `chips-${++count}`;
  const element = new ComposerElement();
  const draft = signal(text);
  const mentions = signal(selected);
  const sent = signal<readonly { draft: string; mentions: readonly HumanMention[] }[]>([]);
  const composer: ComposerEditorDraft = {
    draft,
    mentions,
    attachments: signal([]),
    pendingAttachmentReads: signal(0),
    replyTarget: signal(null),
    recalling: signal(false),
    element,
    controller: { attachmentControls: () => ({}) },
    noteEdit: nothing,
    historyKey: () => false,
    setDraft(next, people) {
      draft.set(next);
      if (people) {
        mentions.set(people);
      }
    },
  };
  effect(() => {
    const next = draft();
    if (element.current() && !untracked(element.composing)) {
      element.write(next);
    }
  });
  const props = signal<ComposerEditorProps>({
    sessionKey: id,
    connected: true,
    canSend: true,
    disabledReason: null,
    assistantName: "Molty",
    queue: [],
    sending: false,
    sessions: null,
    modelCatalog: [],
    modelSwitching: false,
    onSend: () => {
      sent.update((list) => [...list, { draft: draft(), mentions: mentions() }]);
      composer.setDraft("", []);
      return undefined;
    },
    ...options.props,
  });
  const locked = signal(options.dictation ?? false);
  const editor = createComposerEditor({
    props,
    composer,
    goal: {
      mode: signal(null),
      submitting: signal(false),
      activateDraft: () => false,
      restoreCommand: () => false,
      cancel: nothing,
      submit: async () => undefined,
    },
    dictation: {
      snapshot: computed((): ComposerDictationSnapshot => ({
        active: locked(),
        connecting: false,
        finalizing: false,
        transcribing: false,
        recordingAudio: false,
        locksComposer: locked(),
        transcript: "",
        inputLevel: undefined,
        error: null,
        recoveredInsertOffered: false,
        canInsertRecovered: false,
      })),
    },
    paneId: signal(id),
    scopeKey: signal(id),
    basePath: "",
  });
  const menus = createComposerMenus({
    editor,
    props: computed(() => ({
      ...props(),
      currentAgentId: "main",
      gatewayClient: null,
      getSkillCommands: () => SLASH_COMMANDS.filter(({ source }) => source === "skill"),
      onSlashCommand: nothing,
      mentionDirectory: {
        // SAFETY: the menu only sends requests.
        client: {
          request: async (_method: string, { query = "" }: { query?: string }) => ({
            ...PEOPLE,
            users: PEOPLE.users.filter(({ displayName }) =>
              displayName.toLowerCase().includes(query.trim().toLowerCase()),
            ),
          }),
        } as unknown as GatewayBrowserClient,
        ownerKey: "me",
        params: { sessionKey: id, agentId: "main" },
      },
    })),
  });
  if (options.pictures) {
    editor.registerMenus({ ...menus, avatarUrls: options.pictures });
  }
  return {
    id,
    editor,
    menus,
    draft,
    mentions,
    restore: (next: string, people: readonly HumanMention[] = []) =>
      composer.setDraft(next, people),
    sent,
    lock: (next: boolean) => locked.set(next),
    allow: (canSend: boolean) => props.update((current) => ({ ...current, canSend })),
  };
}

/** What the page of a new session connects: its own text area with the state of its draft. */
@Component({
  selector: "gallery-new-session-composer",
  template: `
    <div class="agent-chat__composer-combobox">
      @for (key of [composer.inputKey()]; track key) {
        <textarea
          #field
          class="new-session-page__message"
          rows="1"
          [disabled]="composer.input().disabled"
          [readOnly]="composer.input().readOnly"
          [placeholder]="composer.input().placeholder"
          [attr.aria-label]="composer.input().ariaLabel"
          [attr.data-composer-mentions]="composer.input().mentions"
        ></textarea>
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class NewSessionDemo {
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>("field");
  private readonly revision = signal(0);
  private readonly publish = () => this.revision.update((value) => value + 1);
  private options: NewSessionComposerOptions = {
    agentId: "main",
    canSubmit: true,
    context: undefined,
    draftOwnerKey: "draft:one",
    isCatalogTarget: true,
    message: "",
    requiresModifier: false,
    submitting: false,
    onSubmit: nothing,
    attachmentDraft: new NewSessionAttachmentDraft(this.publish, nothing),
    modelControl: new NewSessionModelControl(nothing),
    onChange: this.publish,
    onInput: (message, mentions) =>
      this.change({ message, ...(mentions ? { mentions } : undefined) }),
  };
  readonly control = createNewSessionComposerTextarea();
  protected readonly composer = createNewSessionComposer({
    options: () => {
      this.revision();
      return this.options;
    },
    textarea: () => this.control,
    referenceEditor: injectComposerChips(),
  });

  constructor() {
    afterRenderEffect((onCleanup) => {
      const textarea = this.field()?.nativeElement;
      if (textarea) {
        untracked(() => onCleanup(this.composer.attachInput(textarea)));
      }
    });
    inject(DestroyRef).onDestroy(() => this.control.disconnect());
  }

  draft() {
    const { message, mentions = [] } = this.options;
    return { draft: message, mentions };
  }

  change(next: Partial<NewSessionComposerOptions>): void {
    this.options = { ...this.options, ...next };
    this.publish();
  }
}

type Stage = {
  readonly kind: "chat" | "new-session";
  readonly chat: ReturnType<typeof createChat>;
  close(): void;
};

@Component({
  selector: "gallery-composer-chips",
  imports: [ComposerEditorView, ComposerMenusView, GalleryState, NewSessionDemo],
  template: `
    @for (demo of demos; track demo.label) {
      <gallery-state [label]="demo.label">
        <div
          class="agent-chat__input demo-chips"
          [class.agent-chat__input--submit-queued]="demo.queued"
          [style.width]="demo.width"
        >
          <openclaw-composer-editor [editor]="demo.chat.editor" />
        </div>
      </gallery-state>
    }

    @for (demo of emptied; track demo.label) {
      <gallery-state [label]="demo.label">
        <div class="agent-chat__input demo-chips">
          <openclaw-composer-editor [editor]="demo.chat.editor" />
        </div>
      </gallery-state>
    }

    <gallery-state label="New Session">
      <div class="agent-chat__input demo-chips">
        <gallery-new-session-composer #newSession />
      </div>
    </gallery-state>

    <gallery-state label="Phone, before the text gets focus">
      <div
        class="agent-chat__composer-shell"
        data-mobile-composer="true"
        data-composer-resting="true"
      >
        <div class="agent-chat__input demo-chips demo-chips--resting">
          <openclaw-composer-editor [editor]="resting.editor" />
        </div>
      </div>
    </gallery-state>

    <gallery-state label="In a very low conversation">
      <div class="demo-low">
        <div class="agent-chat__input demo-chips">
          <openclaw-composer-editor [editor]="low.editor" />
        </div>
      </div>
    </gallery-state>

    <!-- For src/app/chat/composer/editor/testing/composer-chips.browser.mjs -->
    @for (stage of stages(); track stage.chat.id) {
      <div class="agent-chat__input demo-chips" [id]="'stage-' + $index">
        @if (stage.kind === "chat") {
          <app-composer-menus [editor]="stage.chat.editor" [menus]="stage.chat.menus" />
          <openclaw-composer-editor [editor]="stage.chat.editor" />
        } @else {
          <gallery-new-session-composer #newSessionStage />
        }
      </div>
    }
  `,
  // A stand-in for the frame of the composer, which another unit draws.
  styles: `
    .demo-chips {
      position: relative;
      box-sizing: border-box;
      display: flex;
      max-width: min(48rem, 100%);
      padding: var(--chat-composer-editor-inset-block) var(--chat-composer-editor-scroll-inset);
      border: 1px solid var(--border);
      border-radius: 14px;
      background: var(--card);
    }

    .demo-chips--resting {
      padding: 7px 14px;
    }

    .demo-low {
      height: 150px;
      container: chat-conversation / size;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ComposerChipsSection {
  private readonly injector = inject(EnvironmentInjector);
  private readonly newSession = viewChild.required<NewSessionDemo>("newSession");
  private readonly newSessionStage = viewChild<NewSessionDemo>("newSessionStage");
  protected readonly stages = signal<readonly Stage[]>([]);

  protected readonly demos = [
    this.demo(
      "People, a skill and a session",
      `@Alex please check $clawhub with @Bob before ${PLAN} is done.`,
      {
        pictures: PICTURES,
      },
    ),
    this.demo("A name that is wider than the text", `Ask ${LONG_NAME} about it`, {
      width: "230px",
    }),
    this.demo("Several lines", `@Alex\n\n1. $clawhub\n2. ${PLAN}\n\n@Bob, thanks`),
    this.demo("Longer than the field", `@Alex\n${"A line of a long draft for @Bob.\n".repeat(24)}`),
    this.demo("Without permission", `Ask @Alex about $clawhub`, { props: { canSend: false } }),
    this.demo("During a dictation", `Ask @Alex about $clawhub`, { dictation: true }),
    this.demo("Waits for the conversation", `Ask @Alex about ${PLAN}`, { queued: true }),
    this.demo("Right to left", `אפשר לשאול את @Alex על $clawhub?`),
  ];
  /** Their chips are deleted, but the editor stays. */
  protected readonly emptied = [
    { label: "Emptied", chat: createChat({ text: "@Alex", mentions: [ALEX] }) },
    {
      label: "Emptied, with a prediction",
      chat: createChat({ text: "@Alex", mentions: [ALEX], props: PREDICTION }),
    },
  ];
  protected readonly resting = createChat({
    text: "Ask @Alex whether this draft fits into one line of the phone composer",
    mentions: [{ profileId: "alex", start: 4, end: 9 }],
  });
  protected readonly low = createChat({
    text: "Ask @Alex after",
    mentions: [{ profileId: "alex", start: 4, end: 9 }],
  });

  constructor() {
    const stopPictures = servePictures();
    setAvatarGatewayOrigin(location.origin, ["gallery"]);
    installSkills([["clawhub", "ClawHub"]]);
    effect(() => {
      const demo = this.newSession();
      const message = `Ask @Alex to try $clawhub and read ${PLAN}`;
      untracked(() => demo.change({ message, mentions: people(message, ["alex", "@Alex"]) }));
    });
    effect((onCleanup) => {
      const timer = setInterval(() => {
        const waiting = this.emptied.filter(({ chat }) => {
          const textarea = chat.editor.options.composer.element.current();
          return chat.draft() && !(textarea && readComposerEditor(textarea));
        });
        if (!waiting.length) {
          clearInterval(timer);
          this.emptied.forEach(({ chat }) => chat.restore(""));
          const sessionKey = this.emptied[1]!.chat.id;
          const payload = { sessionKey, runId: "run", state: "final" };
          setTimeout(() => answered?.({ type: "event", event: "chat", payload }), 50);
        }
      }, 20);
      onCleanup(() => clearInterval(timer));
    });
    Object.assign(globalThis, { composerChips: this.tools() });
    inject(DestroyRef).onDestroy(() => {
      stopPictures();
      setAvatarGatewayOrigin(null);
      replaceSlashCommands(buildFallbackSlashCommands());
      this.stages().forEach((stage) => stage.close());
      Reflect.deleteProperty(globalThis, "composerChips");
    });
  }

  private demo(
    label: string,
    text: string,
    { width, queued, ...options }: FixtureOptions & { width?: string; queued?: boolean } = {},
  ) {
    const labels = [text.includes(LONG_NAME) ? LONG_NAME : "@Alex", "@Bob"];
    const mentions = people(
      text,
      ...labels
        .filter((name) => text.includes(name))
        .map((name) => [name === "@Bob" ? "bob" : "alex", name] as const),
    );
    return { label, width, queued, chat: createChat({ text, mentions, ...options }) };
  }

  /** What the browser tests need and a person cannot do: another draft, and a look at the state. */
  private tools() {
    const stage = (index: number) => this.stages()[index]!;
    const root = (index: number) => document.querySelector<HTMLElement>(`#stage-${index}`)!;
    const textarea = (index: number) => root(index).querySelector("textarea")!;
    return {
      open: (options: FixtureOptions & { kind?: Stage["kind"] } = {}) => {
        const injector = createEnvironmentInjector([], this.injector);
        const chat = runInInjectionContext(injector, () => createChat(options));
        const kind = options.kind ?? "chat";
        this.stages.update((list) => [...list, { kind, chat, close: () => injector.destroy() }]);
      },
      close: () => {
        this.stages().forEach(({ close }) => close());
        this.stages.set([]);
        installSkills([["clawhub", "ClawHub"]]);
      },
      restore: (index: number, draft: string, mentions: readonly HumanMention[] = []) => {
        if (stage(index).kind === "chat") {
          stage(index).chat.restore(draft, mentions);
        } else {
          this.newSessionStage()!.change({ message: draft, mentions });
        }
      },
      changeOwner: (draftOwnerKey: string, message: string) =>
        this.newSessionStage()!.change({ draftOwnerKey, message, mentions: [] }),
      value: (index: number) => {
        const { kind, chat } = stage(index);
        return kind === "chat"
          ? { draft: chat.draft(), mentions: chat.mentions() }
          : this.newSessionStage()!.draft();
      },
      sent: (index: number) => stage(index).chat.sent(),
      lock: (index: number, locked: boolean) => stage(index).chat.lock(locked),
      allow: (index: number, canSend: boolean) => stage(index).chat.allow(canSend),
      setSkills: installSkills,
      textarea,
      editor: (index: number) => readComposerEditor(textarea(index)),
      view: async (index: number) => {
        const { EditorView } = await import("@codemirror/view");
        return EditorView.findFromDOM(root(index));
      },
      state: () => import("@codemirror/state"),
      focus: (index: number) => focusComposerInput(textarea(index)),
      select: (index: number, start: number, end = start) =>
        selectComposerInput(textarea(index), start, end),
    };
  }
}
