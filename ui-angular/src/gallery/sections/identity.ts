import {
  ChangeDetectionStrategy,
  Component,
  createEnvironmentInjector,
  CUSTOM_ELEMENTS_SCHEMA,
  DestroyRef,
  EnvironmentInjector,
  inject,
  signal,
} from "@angular/core";
import type { AgentsAvatarGenerateResult } from "@openclaw/gateway-protocol";
import { SYSTEM_AGENT_ID } from "@openclaw-src/system-agent/agent-id.ts";
import type { GatewaySessionRow, PresenceEntry, SessionsListResult } from "@ui/api/types.ts";
import { personActivityRouting } from "@ui/components/person-activity-link.ts";
import { setAvatarGatewayOrigin } from "@ui/lib/identity-avatar-context.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { createAvatarPicker } from "../../app/pages/agents/state/avatar-picker";
import { AVATAR_HATS } from "../../app/shared/brand/artwork/hats";
import { themeBranding } from "../../app/shared/brand/theme-branding";
import { DialogHost } from "../../app/shared/dialogs/dialog-host";
import { ToastHost } from "../../app/shared/dialogs/toast-host";
import { AgentAvatarFace } from "../../app/shared/identity/agent-avatar-face";
import { AgentAvatarHat } from "../../app/shared/identity/agent-avatar-hat";
import {
  AgentCreateDialog,
  type NewAgentIdentity,
} from "../../app/shared/identity/agent-create-dialog";
import { AgentEmojiPicker } from "../../app/shared/identity/agent-emoji-picker";
import { AgentIdentityAvatar } from "../../app/shared/identity/agent-identity-avatar";
import { agentTreeOptions, type AgentRosterRow } from "../../app/shared/identity/agent-options";
import { AgentRowChip } from "../../app/shared/identity/agent-row-chip";
import { AgentScopeControl } from "../../app/shared/identity/agent-scope-control";
import { AgentSelect, type AgentSelectOption } from "../../app/shared/identity/agent-select";
import { AvatarPickerPanel, loadAvatarPreset } from "../../app/shared/identity/avatar-picker-panel";
import { AvatarStatus } from "../../app/shared/identity/avatar-status";
import {
  PersonActivityCard,
  type PersonCardInput,
} from "../../app/shared/identity/person-activity-card";
import { PersonReference } from "../../app/shared/identity/person-reference";
import { providePersonReferences } from "../../app/shared/identity/person-reference-element";
import { SessionOwnerChip } from "../../app/shared/identity/session-owner-chip";
import { createIdentityContext } from "../../app/shared/identity/testing/identity-context";
import { ViewerAvatar } from "../../app/shared/identity/viewer-avatar";
import { ViewerFacepile } from "../../app/shared/identity/viewer-facepile";
import { GalleryState } from "../gallery-state";

const NOW = Date.now();
const MINUTE = 60_000;
const AGENT_PICTURE = "/avatar/main";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The gateway would send this. */
async function paint(url: string): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const context = canvas.getContext("2d")!;
  const hue = [...url].reduce((sum, letter) => sum + letter.charCodeAt(0) * 7, 0) % 360;
  const sky = context.createLinearGradient(0, 0, 0, 96);
  sky.addColorStop(0, `hsl(${hue} 70% 75%)`);
  sky.addColorStop(1, `hsl(${hue + 40} 60% 45%)`);
  context.fillStyle = sky;
  context.fillRect(0, 0, 96, 96);
  context.fillStyle = `hsl(${hue + 180} 50% 25%)`;
  context.beginPath();
  context.arc(48, 38, 16, 0, 7);
  context.arc(48, 92, 32, 0, 7);
  context.fill();
  return new Promise((resolve) => canvas.toBlob(resolve));
}

function servePictures(): () => void {
  const { fetch } = globalThis;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (!/^\/(?:avatar|api\/users)\//u.test(url.pathname)) {
      return fetch(input, init);
    }
    if (url.pathname.includes("slow")) {
      return new Promise<never>(() => undefined);
    }
    return url.pathname.includes("broken")
      ? new Response(null, { status: 404 })
      : new Response(await paint(url.pathname), { headers: { "content-type": "image/png" } });
  };
  return () => (globalThis.fetch = fetch);
}

const roster: AgentRosterRow[] = [
  { id: "main", name: "Gardener", identity: { avatar: AGENT_PICTURE } },
  { id: "translator", name: "Translator for technical documentation", creatorAgentId: "main" },
  { id: "reviewer", name: "Reviewer", creatorAgentId: "translator", identity: { emoji: "🦉" } },
  { id: "scout-1", name: "Scout", creatorAgentId: "reviewer" },
  { id: "scout-2", name: "Scout" },
  ...["Baker", "Clerk", "Diver", "Editor"].map((name) => ({ id: name.toLowerCase(), name })),
];

const person = (name: string, avatar?: string): PresenceViewer => {
  const id = `profile-${name.toLowerCase().split(" ")[0]}`;
  return {
    id,
    identity: { type: "profile", id },
    name,
    avatarUrl: avatar && `/api/users/${id}${avatar}/avatar`,
    watchedSessions: [],
  };
};
const ada = person("Ada Lovelace", "-1");
const grace = person("Grace Hopper");
const people = [
  ada,
  grace,
  person("Linus Slow", "-slow"),
  person("Broken Picture", "-broken"),
  person("김 하늘"),
  person("Margaret Hamilton", "-2"),
];
const participants = [
  { identity: { type: "agent" as const, id: "reviewer" }, label: "Reviewer" },
  { identity: { type: "profile" as const, id: ada.id }, label: ada.name, avatarUrl: ada.avatarUrl },
];

const session = (key: string, label: string, minutes: number, owner?: string) =>
  ({
    key: `agent:main:${key}`,
    label,
    kind: "direct",
    updatedAt: NOW - minutes * MINUTE,
    ...(owner && {
      createdActor: { type: "human", id: owner, identity: { type: "profile", id: owner } },
    }),
  }) as GatewaySessionRow;
const sessions = [
  session("launch", "Launch notes for the autumn release", 1),
  session("engine", "A long conversation about the analytical engine", 34, ada.id),
  session("weaving", "Weaving patterns", 300, ada.id),
];

const entry = (user: PresenceViewer, idleMinutes: number, timeZone?: string): PresenceEntry => ({
  ts: NOW,
  lastActivityAt: NOW - idleMinutes * MINUTE,
  timeZone,
  user: { id: user.id, identity: user.identity, name: user.name, avatarUrl: user.avatarUrl },
  watchedSessions: ["agent:main:launch"],
});

const profiles = [ada, grace].map(({ id, name }) => ({
  id,
  displayName: name,
  avatarMime: null,
  mergedInto: null,
  createdAt: 1,
  updatedAt: 1,
  emails: [],
  githubIdentity: null,
  hasAvatar: false,
}));

const BLOSSOM = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="44" fill="#f4b6c2"/><circle cx="48" cy="48" r="18" fill="#7a4988"/></svg>`;

async function answer(method: string): Promise<unknown> {
  if (method === "users.list") {
    return { profiles };
  }
  if (method === "agents.avatar.generate") {
    await pause(1_200);
    return { name: "Blossom", description: "A flower that likes to help.", svg: BLOSSOM };
  }
  return new Promise<never>(() => undefined);
}

const app = createIdentityContext({
  agents: roster,
  sessions,
  presence: [entry(ada, 0.2, "Asia/Kolkata"), entry(grace, 12)],
  request: answer,
});

const card = (
  user: PresenceViewer,
  entries: PresenceEntry[] | undefined,
  rows: GatewaySessionRow[] | null | undefined,
): PersonCardInput => ({
  user: { ...user, entries, watchedSessions: entries?.[0]?.watchedSessions ?? [] },
  sessionData: {
    presencePayload: undefined,
    sessions: rows
      ? { status: "ready", result: { sessions: rows } as SessionsListResult }
      : { status: rows === null ? "unavailable" : "loading" },
  },
  watchAgentId: "main",
  mainKey: "main",
  globalScope: false,
  routing: personActivityRouting(app.context),
  openSession: () => undefined,
});

@Component({
  selector: "gallery-identity",
  imports: [
    AgentAvatarFace,
    AgentAvatarHat,
    AgentCreateDialog,
    AgentEmojiPicker,
    AgentIdentityAvatar,
    AgentRowChip,
    AgentScopeControl,
    AgentSelect,
    AvatarPickerPanel,
    AvatarStatus,
    DialogHost,
    GalleryState,
    PersonActivityCard,
    PersonReference,
    SessionOwnerChip,
    ToastHost,
    ViewerAvatar,
    ViewerFacepile,
  ],
  // For <openclaw-person-reference>, which rendered markdown has.
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: "./identity.html",
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin: 0 0 12px;
    }

    .row > openclaw-agent-identity-avatar {
      width: 28px;
      height: 28px;
      font-size: 14px;
    }

    .big > * {
      width: 56px;
      height: 56px;
      font-size: 28px;
    }

    .roomy {
      margin: 3px;
    }

    .big-dot {
      --avatar-status-size: 10px;
    }

    .panel {
      padding: 8px;
      background: var(--panel-strong);
    }

    .narrow {
      width: 120px;
    }

    .fields {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
      gap: 12px;
      align-items: center;
    }

    .cards {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      align-items: flex-start;
    }

    .card {
      border: 1px solid var(--border);
      border-radius: var(--menu-radius);
      background: var(--popover);
      overflow: auto;
    }
  `,
  providers: [{ provide: APPLICATION_CONTEXT, useFactory: () => app.context }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class IdentitySection {
  protected readonly agents = [
    { id: "main", name: "Picture", avatar: AGENT_PICTURE },
    { id: "slow", name: "Loading", avatar: "/avatar/slow" },
    { id: "broken", name: "Failed", avatar: "/avatar/broken" },
    { id: "looked-up", name: "Not known yet", pending: true },
    { id: "owl", name: "Emoji", textAvatar: "🦉" },
    { id: "letters", name: "Letters", textAvatar: "AB" },
    { id: SYSTEM_AGENT_ID, name: "OpenClaw" },
  ];
  protected readonly hats = Object.keys(AVATAR_HATS);
  protected readonly branding = themeBranding();
  protected readonly faces = Array.from({ length: 24 }, (_, index) => `agent-${index}`);
  protected readonly lateAgent = signal({ id: "late", name: "Changing", avatar: "/avatar/late" });

  protected readonly ada = ada;
  protected readonly grace = grace;
  protected readonly people = people;
  protected readonly activities = ["active", "idle", "unknown", "offline"] as const;
  protected readonly routing = personActivityRouting(app.context);
  protected readonly participants = participants;
  protected readonly owners: SessionCreatedActor[] = [
    { type: "human", id: "ada@example.com", label: "Ada Lovelace" },
    {
      type: "human",
      id: ada.id,
      label: ada.name,
      identity: ada.identity,
      avatarUrl: ada.avatarUrl,
    },
    {
      type: "agent",
      id: "reviewer",
      label: "Reviewer",
      identity: { type: "agent", id: "reviewer" },
    },
  ];

  protected readonly roster = roster;
  protected readonly tree = agentTreeOptions(roster);
  protected readonly badges: AgentSelectOption[] = [
    { value: "", label: "Any agent", icon: "users" },
    { value: "main", label: "Gardener", badge: "Default", agent: roster[0] },
    { value: "reviewer", label: "Reviewer", disabled: true, agent: roster[2] },
  ];
  protected readonly chosen = signal("reviewer");
  protected readonly selection = app.selection;
  protected readonly emoji = signal<string | null>("🦉");

  protected readonly picture = signal<string | null>(null);
  protected readonly picker = createAvatarPicker({
    disabled: () => false,
    loadPreset: loadAvatarPreset,
    generate: async () => (await answer("agents.avatar.generate")) as AgentsAvatarGenerateResult,
    select: (picture) => this.picture.set(picture),
    upload: () => undefined,
  });

  protected readonly dialog = signal(false);
  protected readonly outcome = signal("");
  protected readonly cards: PersonCardInput[] = [
    card(ada, [entry(ada, 0.2, "Asia/Kolkata")], sessions),
    card({ ...grace, isGuest: true }, [entry(grace, 12)], null),
    card(person("Sam"), [], []),
    card(person("Loading"), undefined, undefined),
  ];

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(servePictures());
    setAvatarGatewayOrigin(location.origin, ["gallery"]);
    const elements = createEnvironmentInjector(
      [providePersonReferences(), { provide: APPLICATION_CONTEXT, useValue: app.context }],
      inject(EnvironmentInjector),
    );
    destroyRef.onDestroy(() => elements.destroy());
  }

  protected swap(): void {
    this.lateAgent.update((agent) => ({ ...agent, avatar: `${agent.avatar}r` }));
  }

  protected open(scopes: string[]): void {
    const { hello } = app.context.gateway.snapshot;
    app.emit({ hello: { ...hello!, auth: { ...hello!.auth!, scopes } } });
    this.dialog.set(true);
  }

  protected created({ name, avatar }: NewAgentIdentity): void {
    this.dialog.set(false);
    this.outcome.set(`${name}, ${avatar ? "with" : "without"} a picture`);
  }
}
