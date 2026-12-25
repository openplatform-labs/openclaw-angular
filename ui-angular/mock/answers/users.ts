import type {
  UsersAuthConnectCatalogResult,
  UsersAuthConnectStatusResult,
  UsersChannelIdentityResult,
  UsersGitHubStatusResult,
  UsersListChannelIdentitiesResult,
  UsersListModelAccountsResult,
  UsersListResult,
  UsersPersonalFileGetResult,
  UsersSelfResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  DAY,
  digest,
  HOUR,
  isRecord,
  MINUTE,
  optionalText,
  type Params,
  Refusal,
  text,
  type World,
} from "./kit.ts";

type Profile = UsersListResult["profiles"][number];
type Account = NonNullable<UsersChannelIdentityResult["accounts"]>[number];
type ModelAccount = UsersListModelAccountsResult["accounts"][number];
type Identity = UsersListChannelIdentitiesResult["links"][number]["identity"];

const PROVIDERS: UsersAuthConnectCatalogResult["providers"] = [
  {
    id: "openai",
    label: "OpenAI",
    methods: [
      { id: "browser", label: "Browser sign-in" },
      { id: "device", label: "Device code", hint: "For machines without a browser" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic",
    methods: [{ id: "token", label: "Setup token" }],
  },
];

const COLORS = ["#5d7fc5", "#8a3ffc", "#007d79", "#b28600", "#9f1853", "#0e6027"];
const known = new Map<string, string>();

/** The picture that /api/users/<id>/avatar serves: the first letter on a color. */
export function avatarOf(profileId: string): string | undefined {
  const name = known.get(profileId);
  if (!name) return undefined;
  const fill = COLORS[[...known.keys()].indexOf(profileId) % COLORS.length];
  const letter = name.charAt(0).replace(/[^\p{L}\p{N}]/u, "?");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${fill}"/><text x="48" y="62" font-family="sans-serif" font-size="40" text-anchor="middle" fill="#fff">${letter}</text></svg>`;
}

export function userAnswers(world: World): Answers {
  const { now, prepared } = world;
  // SAFETY: the original mock types this answer the same way.
  const { profile: self } = prepared["users.self"] as UsersSelfResult;
  const person = (id: string, displayName: string, more: Partial<Profile> = {}): Profile => ({
    id,
    displayName,
    avatarMime: null,
    mergedInto: null,
    createdAt: now - 60 * DAY,
    updatedAt: now - 3 * DAY,
    emails: [`${displayName.toLowerCase()}@example.com`],
    githubIdentity: null,
    hasAvatar: false,
    ...more,
  });
  const github = (login: string) => ({
    login,
    profileUrl: `https://github.com/${login}`,
    avatarUrl: `/api/users/github-${login}/avatar`,
  });
  let profiles: Profile[] = [
    {
      ...self,
      role: "administrator",
      effectiveRole: "administrator",
      roleSource: "assigned",
      gitCoauthorAvailable: true,
    },
    person("presence-colin", "Colin", {
      role: "operator",
      effectiveRole: "operator",
      roleSource: "assigned",
    }),
    person("presence-patricia", "Patrick", {
      emails: ["patrick.erichsen@example.com"],
      effectiveRole: "viewer",
      roleSource: "default",
    }),
    person("profile-mira", "Mira", {
      githubIdentity: github("mira-example"),
      effectiveRole: "operator",
      roleSource: "githubLogin",
    }),
    person("profile-sam", "Sam", { effectiveRole: "viewer", roleSource: "default" }),
    person("profile-lee", "Lee", {
      role: "guest",
      effectiveRole: "guest",
      roleSource: "assigned",
      isGuest: true,
    }),
  ];
  const remember = () => {
    for (const { id, displayName } of profiles) known.set(id, displayName ?? "?");
  };
  remember();

  const find = (params: Params, name = "profileId"): Profile => {
    const id = text(params, name);
    const found = profiles.find((entry) => entry.id === id);
    if (!found) throw new Refusal(`profile "${id}" not found`);
    return found;
  };
  const save = (profile: Profile, changes: Partial<Profile>) => {
    const saved = { ...profile, ...changes, updatedAt: Date.now() };
    profiles = profiles.map((entry) => (entry === profile ? saved : entry));
    remember();
    if (saved.id === self.id) {
      const { role: _role, effectiveRole: _effective, roleSource: _source, ...own } = saved;
      world.set("users.self", { profile: { ...self, ...own } });
    }
    return { profile: saved };
  };
  /** The role without an assignment, as the configuration gives it. */
  async function inheritedRole(): Promise<string> {
    const { config } = await world.ask("config.get");
    const gateway = isRecord(config) && isRecord(config.gateway) ? config.gateway : {};
    const roles = isRecord(gateway.roles) ? gateway.roles : {};
    return typeof roles.default === "string" ? roles.default : "viewer";
  }

  const personalFiles = new Map<string, string>([
    ["main", "# About me\n\nI prefer short answers and metric units.\n"],
  ]);
  const personalFile = (agentId: string): UsersPersonalFileGetResult => {
    const content = personalFiles.get(agentId);
    return {
      agentId,
      profileId: self.id,
      content: content ?? "",
      hash: content === undefined ? null : digest(content),
      missing: content === undefined,
    };
  };

  let accounts: Account[] = [
    {
      channelId: "discord",
      accountId: "team",
      label: "Discord",
      available: true,
      senderIds: ["riley#1204"],
      roleDmAccess: true,
    },
    {
      channelId: "telegram",
      accountId: "main",
      label: "Telegram",
      available: true,
      senderIds: ["@riley_example"],
    },
    {
      channelId: "whatsapp",
      accountId: "default",
      label: "WhatsApp",
      available: true,
      senderIds: [],
    },
  ];
  const setSenders = (params: Params, senderIds: string[]) => {
    accounts = accounts.map((entry) =>
      entry.channelId === params.channelId && entry.accountId === params.accountId
        ? { ...entry, senderIds }
        : entry,
    );
  };

  const identities: UsersListChannelIdentitiesResult["links"] = [
    {
      profileId: "presence-colin",
      identity: { channelId: "telegram", accountId: "main", senderId: "@colin_example" },
    },
  ];
  // SAFETY: the protocol check of the caller requires the three texts.
  const identityOf = (params: Params) => params.identity as Identity;
  const sameIdentity = (a: Identity, b: Identity) =>
    a.channelId === b.channelId && a.accountId === b.accountId && a.senderId === b.senderId;

  const modelAccounts: ModelAccount[] = [
    {
      provider: "openai",
      authProfileId: "openai:work",
      label: "riley@example.com",
      authType: "oauth",
      selected: true,
    },
    {
      provider: "openai",
      authProfileId: "openai:home",
      label: "Home",
      authType: "api_key",
      selected: false,
    },
    {
      provider: "anthropic",
      authProfileId: "anthropic:main",
      label: "Claude Max",
      authType: "token",
      selected: false,
    },
  ];
  const links = () =>
    modelAccounts
      .filter(({ selected }) => selected)
      .map(({ provider, authProfileId }) => ({
        provider,
        authProfileId,
        updatedAt: now - 2 * DAY,
      }));
  const select = (authProfileId: string) => {
    const chosen = modelAccounts.find((entry) => entry.authProfileId === authProfileId);
    if (!chosen) throw new Refusal(`account "${authProfileId}" not found`);
    for (const entry of modelAccounts) {
      if (entry.provider === chosen.provider) entry.selected = entry === chosen;
    }
    return { links: links() };
  };
  let connecting: { id: string; provider: string; startedAt: number } | undefined;
  const connectStatus = (params: Params): UsersAuthConnectStatusResult => {
    if (!connecting || params.connectId !== connecting.id) return { status: "expired" };
    return {
      status: "pending",
      step: {
        id: "redirect",
        type: "text",
        message: "Paste the address of the page that sign-in ends on.",
        externalUrl: "https://auth.example.test/authorize",
      },
    };
  };

  const system = {
    source: "system-detected",
    credentialKind: "native",
    credentialState: "available",
    account: { login: "octo-riley" },
    gitAuthor: { name: "Riley", email: "riley@example.com" },
    evidence: "github-api",
    accessExpiresAtMs: null,
    refreshState: "not_applicable",
    oauthScopes: ["repo", "workflow"],
    repositoryGrants: "unknown",
  } satisfies UsersGitHubStatusResult["system"];
  const DISCONNECTED: UsersGitHubStatusResult["personal"] = {
    state: "disconnected",
    generation: null,
    account: null,
    accessExpiresAtMs: null,
    refreshState: "not_applicable",
    pending: null,
  };
  let personal: UsersGitHubStatusResult["personal"] = DISCONNECTED;
  let authorization: { requestId: string; polls: number } | undefined;

  return {
    "users.list": () => ({ profiles }) satisfies UsersListResult,
    "users.setRole": async (params) => {
      const role = params.role;
      return typeof role === "string"
        ? save(find(params), { role, effectiveRole: role, roleSource: "assigned" })
        : save(find(params), {
            role: undefined,
            effectiveRole: await inheritedRole(),
            roleSource: "default",
          });
    },
    "users.create": (params) => {
      const displayName = text(params, "displayName");
      const profileId = `profile-${digest(displayName + Date.now()).slice(0, 8)}`;
      profiles = [...profiles, person(profileId, displayName, { emails: [] })];
      remember();
      return { profileId };
    },
    "users.merge": (params) => {
      const source = find(params, "sourceProfileId");
      const target = find(params, "targetProfileId");
      const merged = save(target, { emails: [...new Set([...target.emails, ...source.emails])] });
      profiles = profiles.filter((entry) => entry !== source);
      return { ...merged, movedAliasKinds: source.emails.length > 0 ? ["email"] : [] };
    },
    "users.setDisplayName": (params) =>
      save(find(params), { displayName: optionalText(params, "displayName") ?? null }),
    "users.setAvatar": (params) => {
      const profile = find(params);
      const mime = params.mime;
      if (mime !== "image/png" && mime !== "image/jpeg" && mime !== "image/webp") {
        throw new Refusal("invalid params: mime");
      }
      return {
        ...save(profile, { avatarMime: mime, hasAvatar: true }),
        avatarRevision: digest(text(params, "avatarBase64")).slice(0, 16),
      };
    },
    "users.linkEmail": (params) => {
      const target = find(params, "targetProfileId");
      return save(target, { emails: [...new Set([...target.emails, text(params, "email")])] });
    },
    "users.personalFile.get": (params) => personalFile(text(params, "agentId")),
    "users.personalFile.set": (params) => {
      const agentId = text(params, "agentId");
      if (params.expectedHash !== personalFile(agentId).hash) {
        throw new Refusal("The personal file changed since it was read.");
      }
      personalFiles.set(agentId, typeof params.content === "string" ? params.content : "");
      return personalFile(agentId);
    },
    "users.channelIdentity": (params) => {
      switch (params.action) {
        case "code":
          return {
            status: "pending",
            code: "7F3K2Q",
            expiresAt: Date.now() + 10 * MINUTE,
          } satisfies UsersChannelIdentityResult;
        case "start":
          return {
            status: "pending",
            requestId: "mock-request",
            authorizationUrl: "https://discord.example.test/oauth",
          } satisfies UsersChannelIdentityResult;
        case "poll":
          setSenders(params, ["riley#1204"]);
          return { status: "linked" } satisfies UsersChannelIdentityResult;
        case "cancel":
          return { status: "cancelled" } satisfies UsersChannelIdentityResult;
        case "disconnect":
          setSenders(params, []);
      }
      const channelId = optionalText(params, "channelId");
      return {
        status: "ready",
        accounts: accounts.filter((entry) => !channelId || entry.channelId === channelId),
      } satisfies UsersChannelIdentityResult;
    },
    "users.listChannelIdentities": (params) => ({
      links: identities.filter(({ profileId }) => profileId === params.profileId),
    }),
    "users.linkChannelIdentity": (params) => {
      const link = { profileId: find(params).id, identity: identityOf(params) };
      identities.push(link);
      return link;
    },
    "users.unlinkChannelIdentity": (params) => {
      const identity = identityOf(params);
      const index = identities.findIndex(
        (link) => link.profileId === params.profileId && sameIdentity(link.identity, identity),
      );
      if (index >= 0) identities.splice(index, 1);
      return { removed: index >= 0 };
    },
    "users.listModelAccounts": (params) =>
      ({
        profileId: optionalText(params, "profileId") ?? self.id,
        accounts: structuredClone(modelAccounts),
        links: links(),
      }) satisfies UsersListModelAccountsResult,
    "users.selectModelAccount": (params) => select(text(params, "authProfileId")),
    "users.linkAuthProfile": (params) => select(text(params, "authProfileId")),
    "users.unlinkAuthProfile": (params) => {
      for (const entry of modelAccounts) {
        if (entry.provider === params.provider) entry.selected = false;
      }
      return { links: links() };
    },
    "users.listAuthLinks": () => ({ links: links() }),
    "users.authConnect.catalog": () =>
      ({ providers: PROVIDERS }) satisfies UsersAuthConnectCatalogResult,
    "users.authConnect.start": (params) => {
      const startedAt = Date.now();
      connecting = { id: digest(String(startedAt)), provider: text(params, "provider"), startedAt };
      return { connectId: connecting.id, expiresAtMs: startedAt + 10 * MINUTE };
    },
    "users.authConnect.status": connectStatus,
    "users.authConnect.answer": (params) => {
      const pending = connectStatus(params);
      if (!connecting || pending.status !== "pending") return pending;
      const { provider } = connecting;
      connecting = undefined;
      const authProfileId = `${provider}:new`;
      if (!modelAccounts.some((entry) => entry.authProfileId === authProfileId)) {
        modelAccounts.push({
          provider,
          authProfileId,
          label: "New account",
          authType: "oauth",
          selected: false,
        });
      }
      return { status: "connected", authProfileId, ...select(authProfileId) };
    },
    "users.authConnect.cancel": () => {
      connecting = undefined;
      return { status: "cancelled" };
    },
    "users.github.status": () => ({ personal, system }) satisfies UsersGitHubStatusResult,
    "users.github.authorize.start": () => {
      authorization = { requestId: crypto.randomUUID(), polls: 0 };
      return {
        requestId: authorization.requestId,
        userCode: "WDJB-MJHT",
        verificationUri: "https://github.com/login/device",
        expiresInMs: 15 * MINUTE,
        pollAfterMs: 2000,
      };
    },
    "users.github.authorize.poll": (params) => {
      if (!authorization || params.requestId !== authorization.requestId) {
        return { status: "expired" };
      }
      if (++authorization.polls < 3) return { status: "pending", retryAfterMs: 2000 };
      authorization = undefined;
      personal = {
        state: "connected",
        generation: crypto.randomUUID(),
        account: { accountId: 583_231, login: "riley-example" },
        accessExpiresAtMs: Date.now() + 8 * HOUR,
        refreshState: "available",
        pending: null,
      };
      return { status: "success", personal };
    },
    "users.github.authorize.cancel": () => {
      authorization = undefined;
      return { cancelled: true };
    },
    "users.github.publishingPreference": (params) => {
      personal = {
        ...personal,
        allowConversationalPublishing: params.allowConversationalPublishing === true,
      };
      return { personal, system };
    },
    "users.github.disconnect": () => {
      personal = DISCONNECTED;
      return { disconnected: true };
    },
  };
}
