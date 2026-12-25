import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import {
  replaceSlashCommands,
  SLASH_COMMANDS,
  type SlashCommandDef,
} from "@ui/lib/chat/commands.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import { createChatAttachmentInputHandle } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import type { ComposerLibraryProps } from "@ui/pages/chat/composer-library-session.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import {
  ChatComposerPlusMenu,
  ChatComposerCapabilityDialogsView,
  ComposerMenusView,
  ComposerPluginPrompt,
  createComposerMenus,
  EmojiMenu,
  HumanMentionMenuView,
  SkillMenu,
  SlashMenu,
  type ComposerMenuOption,
  type EmojiMenuView,
  type MentionMenuView,
  type PlusMenuResourceCatalog,
  type SkillMenuView,
  type SlashMenuView,
} from "../../app/chat/composer-menus/menus";
import {
  ComposerEditorView,
  createComposerEditor,
  type ComposerEditorDraft,
} from "../../app/chat/composer/editor";
import { APPLICATION_GATEWAY, GatewayService } from "../../app/core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import type { AddMcpServerDialog } from "../../app/pages/chat/composer-state/capability/add-mcp-server";
import { ComposerElement } from "../../app/pages/chat/composer-state/composer-element";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { GalleryState } from "../gallery-state";

const nothing = () => undefined;
const forever = () => new Promise<never>(nothing);

replaceSlashCommands([
  ...SLASH_COMMANDS,
  {
    key: "clawhub",
    name: "clawhub",
    description: "Find skills, install them and keep them up to date with one command.",
    source: "skill",
    skillReferenceable: true,
    skillDisplayName: "ClawHub",
  },
  {
    key: "weather",
    name: "weather",
    description: "Reads the forecast",
    source: "skill",
    skillReferenceable: true,
  },
] satisfies SlashCommandDef[]);

const PLUGINS = [
  { id: "github", name: "GitHub", installed: true, hasIcon: false },
  { id: "calendar", name: "Team calendar", installed: true, hasIcon: false },
];
const app = createCardsContext({
  methods: ["plugins.list", "mcp.app.mention"],
  request: async (method, params) => {
    if (method === "plugins.list") {
      return { plugins: PLUGINS };
    }
    if (method !== "mcp.app.mention") {
      return forever();
    }
    const { query, serverName } = params as { query: string; serverName: string };
    if (query === "fail" || serverName === "broken") {
      throw new Error("Not now");
    }
    return {
      resources: ["Roadmap", "Meeting notes", "Travel policy for everyone who works abroad"]
        .filter((name) => name.toLowerCase().includes(query.toLowerCase()))
        .map((name) => ({
          uri: `doc://${name}`,
          name,
          description: `${name}, changed by Ada on Monday`,
        })),
    };
  },
});

const PEOPLE: UsersMentionableResult = {
  users: [
    { profileId: "ada", displayName: "Ada Lovelace", online: true },
    { profileId: "alexandra", displayName: "Alexandra Constantinescu", online: false },
    { profileId: "grace", displayName: "Grace Hopper", online: true },
  ],
  truncated: true,
};

/** A composer that can be used, without a page behind it. */
function createLive(id: string, text = "") {
  const element = new ComposerElement();
  const draft = signal(text);
  const mentions = signal<readonly HumanMention[]>([]);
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
  const props = {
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
      draft.set("");
      return undefined;
    },
  };
  const editor = createComposerEditor({
    props: signal(props),
    composer,
    goal: {
      mode: signal(null),
      submitting: signal(false),
      activateDraft: () => false,
      restoreCommand: () => false,
      cancel: nothing,
      submit: async () => undefined,
    },
    paneId: signal(id),
    scopeKey: signal(id),
    basePath: "",
  });
  const menus = createComposerMenus({
    editor,
    props: signal({
      ...props,
      currentAgentId: "main",
      gatewayClient: null,
      getSkillCommands: () => SLASH_COMMANDS.filter(({ source }) => source === "skill"),
      onSlashCommand: nothing,
      mentionDirectory: {
        // SAFETY: the menu only sends requests.
        client: { request: async () => PEOPLE } as unknown as GatewayBrowserClient,
        ownerKey: "me",
        params: { sessionKey: id, agentId: "main" },
      },
    }),
  });
  return { id, editor, menus, draft, mentions, element };
}

const option = (id: string, name: string, more: Partial<ComposerMenuOption> = {}) =>
  ({
    id,
    active: false,
    current: false,
    keepsFocus: true,
    icon: { kind: "icon", name: "terminal" },
    name: { before: name, match: "", after: "" },
    args: undefined,
    description: undefined,
    value: undefined,
    opensChoices: false,
    select: nothing,
    hover: nothing,
    ...more,
  }) satisfies ComposerMenuOption;

const COMMANDS: SlashMenuView = {
  listboxId: "commands-list",
  label: "Commands",
  activeId: "commands-model",
  revision: 0,
  mode: "commands",
  groups: [
    {
      key: "session",
      heading: "Session",
      options: [
        option("commands-stop", "Stop", {
          icon: { kind: "icon", name: "square" },
          description: "Stop the current run",
        }),
        option("commands-model", "", {
          active: true,
          name: { before: "/", match: "mo", after: "del" },
          args: "[name]",
          icon: { kind: "icon", name: "brain" },
          description:
            "Show or set the model that answers in this conversation, for everyone in it",
          value: "Claude Opus",
          opensChoices: true,
        }),
        option("commands-think", "Effort", {
          icon: { kind: "icon", name: "sparkles" },
          description: "How long to think",
          value: "High",
          opensChoices: true,
        }),
      ],
    },
    {
      key: "skills",
      heading: "Skills",
      options: [
        "clawhub",
        "weather",
        "release-notes",
        "a-skill-with-a-very-long-name-of-its-own",
      ].map((name) =>
        option(`commands-${name}`, `/${name}`, {
          icon: { kind: "icon", name: "sparkles" },
          description: "Find skills, install them and keep them up to date",
        }),
      ),
    },
    {
      key: "tools",
      heading: "Tools",
      options: ["bash", "browser", "files"].map((name) =>
        option(`commands-${name}`, `/${name}`, { description: `Use the ${name} tool` }),
      ),
    },
  ],
};

const VALUES: SlashMenuView = {
  listboxId: "values-list",
  label: "Effort",
  activeId: "values-low",
  revision: 0,
  mode: "arguments",
  groups: [
    {
      key: "values",
      heading: "Effort",
      options: ["Off", "Low", "Medium", "High"].map((name) =>
        option(`values-${name.toLowerCase()}`, name, {
          icon: null,
          active: name === "Low",
          current: name === "High",
          value: name === "High" ? "Current" : undefined,
        }),
      ),
    },
  ],
};

const SKILLS: SkillMenuView = {
  listboxId: "skills-list",
  label: "Skills",
  activeId: "skills-clawhub",
  revision: 0,
  heading: "Skills",
  loading: false,
  options: [
    option("skills-clawhub", "ClawHub", {
      active: true,
      icon: { kind: "icon", name: "sparkles" },
      description: "Find skills, install them and keep them up to date with one command",
    }),
    option("skills-weather", "weather", {
      icon: { kind: "icon", name: "sparkles" },
      description: "Reads the forecast",
    }),
  ],
};

const person = (profileId: string, name: string, more: Partial<ComposerMenuOption> = {}) =>
  option(`people-${profileId}`, name, {
    icon: { kind: "person", person: { profileId, name, avatarUrl: undefined } },
    ...more,
  });
const people = (id: string, more: Partial<MentionMenuView>): MentionMenuView => ({
  listboxId: `people-${id}`,
  label: "People",
  activeId: null,
  revision: 0,
  heading: "People",
  wraps: false,
  loading: false,
  options: [],
  invite: null,
  truncated: null,
  retry: null,
  ...more,
});

const EMOJI: EmojiMenuView = {
  listboxId: "emoji-list",
  label: "Emoji",
  activeId: "emoji-smile",
  revision: 0,
  options: (
    [
      ["smile", "😄"],
      ["smiley", "😃"],
      ["smiling_face_with_three_hearts", "🥰"],
      ["smirk", "😏"],
    ] as const
  ).map(([name, text]) =>
    option(`emoji-${name}`, `:${name}:`, {
      active: name === "smile",
      icon: { kind: "emoji", text },
    }),
  ),
};

const server = (name: string, enabled = true) => ({
  name,
  enabled,
  transport: "stdio" as const,
  target: `${name}-server`,
  auth: null,
  signIn: null,
  toolFilter: false,
  parallel: false,
  tls: null,
});

const tool = (name: string, label: string) => ({
  id: `docs_${name}`,
  label,
  description: label,
  rawDescription: label,
  source: "mcp" as const,
  mcpServer: "docs",
  mcpToolName: name,
});

const pin = {
  skillId: "release",
  name: "Release notes",
  slug: "release-notes",
  description: "Drafts the notes for a release from the pull requests, in the tone of the team.",
  revision: "a",
  ownerProfileId: "ada",
  ownerLabel: "Ada Lovelace",
};
const offer = (skillId: string, name: string) => ({
  ...pin,
  skillId,
  name,
  slug: skillId,
  authorProfileId: "ada",
  shared: true,
  enabled: true,
  removed: false,
  createdAt: 0,
  updatedAt: 0,
  canEdit: false,
});
const library: ComposerLibraryProps = {
  loading: false,
  busy: false,
  error: null,
  canWrite: true,
  onRead: nothing,
  onActivate: nothing,
  onReload: nothing,
  result: {
    entries: [{ ...offer("release", "Release notes"), revision: "b" }],
    profileId: "ada",
    multipleProfiles: false,
    defaultTarget: "personal",
    canManageWorkspace: false,
    defaultSelectionLimit: 10,
    session: {
      sessionKey: "main",
      selections: [pin],
      attachable: [offer("triage", "Triage"), offer("travel", "Travel")],
    },
  },
};

const RESOURCES: PlusMenuResourceCatalog = {
  available: () => true,
  // SAFETY: the menu reads these three of a server.
  servers: () =>
    [
      { serverName: "docs", label: "Documents", mentionTool: "find" },
      { serverName: "broken", label: "Tickets", mentionTool: "find" },
    ] as unknown as ReturnType<PlusMenuResourceCatalog["servers"]>,
  target: () => ({ sessionKey: "main", agentId: "main" }),
};

/** A plus menu whose switches work. */
function createPlus(
  id: string,
  label: string,
  patch: Partial<ChatComposerCapabilityMenuProps> | null = {},
  start: SessionToolOverrides | null = null,
) {
  const overrides = signal(start);
  const capabilities: ChatComposerCapabilityMenuProps | null = patch && {
    basePath: "",
    skills: [
      { key: "notes", name: "Notes", emoji: "📝", enabled: true, baseEnabled: true },
      { key: "weather", name: "weather", enabled: false, baseEnabled: true },
      ...Array.from({ length: 8 }, (_, index) => ({
        key: `skill-${index}`,
        name: `Skill number ${index + 1}`,
        enabled: true,
        baseEnabled: true,
      })),
      { key: "gone", name: "Whisper", enabled: false, baseEnabled: false, missingDeps: true },
    ],
    skillsRead: null,
    library,
    mcpServers: [server("docs"), server("tickets"), server("calendar", false)],
    mcpServersReadState: "ready",
    toolsEffectiveResult: {
      agentId: "main",
      profile: "full",
      groups: [
        {
          id: "mcp",
          label: "MCP",
          source: "mcp",
          tools: [tool("search", "Search documents"), tool("read", "Read a document")],
        },
      ],
      notices: [
        {
          id: "mcp-server-diagnostic:tickets",
          severity: "warning",
          message: "spawn tickets-server ENOENT",
        },
      ],
    },
    toolsEffectiveLoading: false,
    toolsEffectiveError: false,
    toolAccessMutationBlockedReason: null,
    webSearchBaseEnabled: true,
    mutationBlockedReason: null,
    canAdmin: true,
    adminBlockedReason: null,
    onLoadSkills: nothing,
    onPatchToolOverrides: (next) => overrides.set(next),
    onNavigate: nothing,
    onAddServer: nothing,
    onOpenToolAccess: nothing,
    ...patch,
  };
  return { id, label, overrides, capabilities, inputs: createChatAttachmentInputHandle() };
}

const action = (key: string, label: string, more: object = {}) => ({
  key,
  pluginId: "calendar",
  pluginName: "Team calendar",
  label,
  icon: "plug" as const,
  disabled: false,
  running: false,
  run: nothing,
  ...more,
});

@Component({
  selector: "gallery-composer-menus",
  imports: [
    CdsButton,
    ChatComposerPlusMenu,
    ChatComposerCapabilityDialogsView,
    ComposerEditorView,
    ComposerMenusView,
    ComposerPluginPrompt,
    EmojiMenu,
    GalleryState,
    HumanMentionMenuView,
    SkillMenu,
    SlashMenu,
  ],
  providers: [
    GatewayService,
    { provide: APPLICATION_GATEWAY, useValue: app.gateway },
    { provide: APPLICATION_CONTEXT, useValue: app.context },
  ],
  template: `
    <gallery-state label="Type / for commands, $ for skills, @ for people and : for emoji">
      <div class="agent-chat__input demo-input" id="live">
        <app-composer-menus [editor]="live.editor" [menus]="live.menus" />
        <openclaw-composer-editor [editor]="live.editor" />
      </div>
    </gallery-state>

    <gallery-state label="Plus menu">
      <div class="demo-buttons">
        @for (demo of plus; track demo.id) {
          <div class="agent-chat__input demo-button" [id]="demo.id">
            <app-chat-composer-plus-menu
              [attachments]="noFiles"
              [inputHandle]="demo.inputs"
              [capabilities]="demo.capabilities"
              [toolOverrides]="demo.overrides()"
              [disabled]="demo.id === 'plus-disabled'"
              [resourceCatalog]="demo.id === 'plus-more' ? resources : undefined"
              [pluginActions]="demo.id === 'plus-more' ? actions : undefined"
              [microphoneOptions]="demo.id === 'plus-more' ? microphone() : undefined"
              [rootToggles]="demo.id === 'plus-more' ? toggles() : undefined"
            />
            {{ demo.label }}
          </div>
        }
      </div>
    </gallery-state>

    <gallery-state label="Commands">
      <div class="agent-chat__input demo-input"><app-slash-menu [view]="commands" />/mo</div>
    </gallery-state>
    <gallery-state label="Values of a command">
      <div class="agent-chat__input demo-input"><app-slash-menu [view]="values" />/think</div>
    </gallery-state>
    <gallery-state label="Skills">
      <div class="agent-chat__input demo-input"><app-skill-menu [view]="skills" />$</div>
    </gallery-state>
    @for (demo of mentions; track demo.label) {
      <gallery-state [label]="demo.label">
        <div class="agent-chat__input demo-input">
          <app-human-mention-menu [view]="demo.view" />{{ "@" }}
        </div>
      </gallery-state>
    }
    <gallery-state label="Emoji, without the caret that places it">
      <div class="demo-emoji">
        <app-emoji-menu
          [view]="emoji"
          paneId="demo-emoji"
          [textarea]="null"
          [registerPopup]="ignore"
        />
      </div>
    </gallery-state>

    <gallery-state label="Plugin at the start of a draft">
      <div class="agent-chat__input demo-input demo-input--low">
        <openclaw-composer-editor [editor]="prompt.editor">
          <app-composer-plugin-prompt
            composerPrompt
            [text]="prompt.draft()"
            [mentions]="prompt.mentions()"
            [input]="prompt.element.current()"
          />
        </openclaw-composer-editor>
      </div>
    </gallery-state>

    <gallery-state label="Add a server">
      <div class="demo-buttons demo-buttons--low">
        <cds-button id="add-server" size="md" (click)="showServer({})">Add server</cds-button>
        <cds-button id="add-server-busy" size="md" (click)="showServer({ busy: true })"
          >Busy</cds-button
        >
        <cds-button id="add-server-failed" size="md" (click)="showServer(failedServer)"
          >Failed</cds-button
        >
      </div>
    </gallery-state>
    <app-chat-composer-capability-dialogs [dialogs]="dialogs()" />
  `,
  // A stand-in for the frame of the composer, which another unit draws.
  styles: `
    .demo-input {
      position: relative;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      max-width: 48rem;
      margin-block-start: 350px;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: 20px;
      background: var(--card);
    }

    .demo-input--low {
      margin-block-start: 0;
    }

    .demo-buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      margin-block-start: 440px;
    }

    .demo-buttons--low {
      margin-block-start: 0;
    }

    .demo-button {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }

    /* The list is a popover, which only the caret of a text opens. */
    .demo-emoji .oc-overlay.emoji-menu-popup[popover] {
      position: static;
      display: block;
      width: max-content;
    }

    @media (max-width: 640px) {
      .demo-input {
        margin-block-start: 0;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ComposerMenusSection {
  protected readonly live = createLive("live-pane");
  protected readonly prompt = createLive(
    "prompt-pane",
    "@github open the last issue and write what is left to do",
  );
  protected readonly commands = COMMANDS;
  protected readonly values = VALUES;
  protected readonly skills = SKILLS;
  protected readonly emoji = EMOJI;
  protected readonly ignore = () => nothing;
  protected readonly mentions = [
    {
      label: "People",
      view: people("list", {
        activeId: "people-ada",
        options: [
          person("ada", "Ada Lovelace", { active: true, description: "Online" }),
          person("alexandra", "Alexandra Constantinescu of the travel team"),
        ],
        invite: option("people-invite", "Invite someone", {
          icon: { kind: "icon", name: "plus" },
        }),
        truncated: "Type a name to find more people",
      }),
    },
    { label: "People, loading", view: people("loading", { heading: "Loading…", loading: true }) },
    {
      label: "People, failed",
      view: people("failed", { heading: "People could not be loaded.", retry: nothing }),
    },
    {
      label: "People, explained",
      view: people("explained", {
        heading:
          "Only people with access to this Gateway can be named here. Ask an administrator to add the ones that you miss.",
        wraps: true,
      }),
    },
  ];

  protected readonly noFiles = {};
  protected readonly plus = [
    createPlus("plus-root", "Everything"),
    createPlus("plus-more", "Phone, plugins and page"),
    createPlus(
      "plus-changed",
      "Changed for the session",
      {},
      {
        webSearch: false,
        skills: { weather: false, gone: true },
        mcpToolsDeny: { docs: ["search"] },
      },
    ),
    createPlus("plus-offline", "Offline", {
      mutationBlockedReason: "Reconnect to change session tools.",
      toolAccessMutationBlockedReason: "Reconnect to change session tools.",
      canAdmin: false,
      adminBlockedReason: "Only administrators can add servers.",
    }),
    createPlus("plus-loading", "Loading", {
      skillsRead: forever(),
      library: { ...library, loading: true, result: null },
      mcpServersReadState: "loading",
      mcpServers: [],
    }),
    createPlus("plus-failed", "Failed", {
      skillsRead: Promise.reject(new Error("Gone")),
      library: { ...library, error: "The library could not be read.", result: null },
      toolsEffectiveError: true,
    }),
    createPlus("plus-files", "Files only", null),
    createPlus("plus-disabled", "Disabled"),
  ];
  private readonly server = signal<AddMcpServerDialog | null>(null);
  protected readonly dialogs = computed(() => {
    const addServer = this.server();
    return addServer && { addServer, library: null };
  });
  protected readonly failedServer = {
    scope: "everywhere",
    error: "A server with this name exists.",
  } as const;

  protected showServer(patch: Partial<AddMcpServerDialog>): void {
    this.server.set({
      open: true,
      busy: false,
      scope: "session",
      error: null,
      scopeBlockedReason: null,
      submitBlockedReason: null,
      onCancel: () => this.server.set(null),
      onScopeChange: (scope) => this.showServer({ ...patch, scope }),
      onSubmit: async () => this.showServer({ busy: true }),
      ...patch,
    });
  }

  protected readonly resources = RESOURCES;
  protected readonly actions = [
    action("today", "Show today"),
    action("sync", "Sync", { running: true }),
    action("share", "Share", { disabled: true }),
  ];
  private readonly incognito = signal(true);
  protected readonly toggles = computed(() => [
    {
      value: "incognito",
      label: "Incognito",
      icon: "eyeOff" as const,
      checked: this.incognito(),
      disabled: false,
      onChange: (checked: boolean) => this.incognito.set(checked),
    },
  ]);
  private readonly device = signal("usb");
  protected readonly microphone = computed((): MicrophonePickerProps => ({
    devices: [
      { deviceId: "usb", label: "USB microphone" },
      { deviceId: "headset", label: "Headset of a colleague with a very long name (Bluetooth)" },
    ],
    loading: false,
    open: true,
    selectedDeviceId: this.device(),
    voiceActive: true,
    issue: null,
    realtimeStatus: "unavailable",
    dictationStatus: "checking",
    onOpen: nothing,
    onClose: nothing,
    onSelect: (deviceId) => this.device.set(deviceId),
    onStartTalk: nothing,
    onOpenTalkSettings: nothing,
  }));
}
