import { gatewayCredentialScope } from "@openclaw/gateway-client/browser";
import type { AgentsListResult } from "@ui/api/types.ts";
import { clearBootRecords, type BootRecord } from "@ui/app/boot-record.ts";
import { loadSettings, persistSessionToken } from "@ui/app/settings.ts";
import { startApp, type StartupAppOptions } from "./testing/startup-app";

const URL = "/chat/main";
const KEY = "openclaw.control.bootRecord.v1:";
const roster: AgentsListResult = {
  defaultId: "main",
  mainKey: "workspace",
  scope: "per-sender",
  agents: [{ id: "main", name: "Main", identity: { name: "Harbor", emoji: "H" } }],
};

afterEach(() => clearBootRecords());

function seed(): void {
  const { gatewayUrl } = loadSettings();
  persistSessionToken(gatewayUrl, "test-token");
  const record: BootRecord = {
    version: 2,
    recoveryScope: "account-a",
    authMethod: "token",
    // The digest of "test-token".
    credential: "9d17676d",
    scope: gatewayCredentialScope(gatewayUrl),
    savedAt: Date.now(),
    profileId: "profile-a",
    agents: roster,
    groups: [],
    sectionOrder: [],
  };
  localStorage.setItem(KEY + record.scope, JSON.stringify(record));
}

const start = (options: StartupAppOptions = {}) => startApp(URL, { prepare: seed, ...options });

it("starts with the roster of the last visit", () => {
  const { runtime, context } = start();
  expect(runtime.warmBoot).toBe(true);
  runtime.gateway.start();
  expect(runtime.gateway.snapshot.phase).not.toBe("connected");
  expect(context.offlineSessionDefaults).toMatchObject({ mainKey: "workspace" });
  expect(context.agentIdentity.get("main")).toMatchObject({ name: "Harbor", emoji: "H" });
});

it("starts cold without one", () => {
  const { runtime, context } = startApp(URL);
  expect(runtime.warmBoot).toBe(false);
  runtime.gateway.start();
  expect(context.offlineSessionDefaults).toBeNull();
});

it("drops the roster when another connection is opened", () => {
  const { runtime, context } = start();
  runtime.gateway.start();
  runtime.gateway.connect({ gatewayUrl: "wss://other.example", token: "other" });
  expect(runtime.warmBoot).toBe(false);
  expect(context.offlineSessionDefaults).toBeNull();
});

it("drops the roster when the gateway answers for another account", async () => {
  const { runtime, connect } = start();
  await connect();
  expect(runtime.warmBoot).toBe(false);
  expect(localStorage.getItem(KEY + gatewayCredentialScope(loadSettings().gatewayUrl))).toBeNull();
});

it("saves the roster of a live connection for the next visit", async () => {
  const { connect, context } = start({
    prepare: () => persistSessionToken(loadSettings().gatewayUrl, "test-token"),
    auth: {
      role: "operator",
      scopes: ["operator.admin"],
      method: "token",
      recoveryScope: "account-a",
    },
    handlers: {
      "agents.list": () => roster,
      "sessions.groups.list": () => ({ groups: [] }),
      "users.self": () => ({ profile: { id: "profile-a", displayName: "Reader", emails: [] } }),
    },
  });
  await connect();
  await Promise.all([context.agents.ensureList(), context.sessions.groupsLoad()]);
  const key = KEY + gatewayCredentialScope(loadSettings().gatewayUrl);
  await vi.waitFor(() =>
    expect(JSON.parse(localStorage.getItem(key) ?? "null")).toMatchObject({
      recoveryScope: "account-a",
      agents: { mainKey: "workspace" },
    }),
  );
});
