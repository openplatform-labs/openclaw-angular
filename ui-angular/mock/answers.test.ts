import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { wait, type Json } from "./answers/kit.ts";
import { createMockGateway } from "./mock-gateway.ts";
import { loadProtocolSchemas, paramsSchema, problems, resultSchema } from "./protocol-schemas.ts";

type Mock = Awaited<ReturnType<typeof createMockGateway>>;

let mock: Mock;
let schemas: Awaited<ReturnType<typeof loadProtocolSchemas>>;
const asked = new Set<string>();

before(async () => {
  schemas = await loadProtocolSchemas();
  mock = await createMockGateway([]);
});

/** Asks as a client does. The request and the answer must fit the protocol. */
async function ask(method: string, params: Json = {}): Promise<Json> {
  asked.add(method);
  const request = paramsSchema(schemas, method);
  assert.deepEqual(request ? problems(request, params) : [], [], `parameters of ${method}`);
  const answer = await mock.ask(method, params);
  const result = resultSchema(schemas, method);
  assert.deepEqual(result ? problems(result, answer) : [], [], `answer of ${method}`);
  // A page reads more than an empty object.
  assert.notDeepEqual(answer, {}, `answer of ${method}`);
  return structuredClone(answer);
}

const list = (answer: Json, name: string): Json[] => {
  const entries = answer[name];
  assert.ok(Array.isArray(entries), `${name} is a list`);
  return entries;
};
const names = (answer: Json, entries: string, name: string): unknown[] =>
  list(answer, entries).map((entry) => entry[name]);
/** Asks until the answer is as expected. For work that the mock does over time. */
async function until(
  method: string,
  params: Json,
  done: (answer: Json) => boolean,
): Promise<Json> {
  for (let round = 0; round < 60; round++) {
    const answer = await ask(method, params);
    if (done(answer)) return answer;
    await wait(250);
  }
  throw new Error(`${method} did not finish`);
}

test("agents", async () => {
  const placed = await ask("agents.list", { includeSessionPlacement: true });
  assert.deepEqual(placed.sessionPlacement, {}, "new sessions wait for this policy");
  const before = await ask("agents.list");
  await ask("agents.create", { name: "Night Owl", emoji: "🦉", model: "openai/gpt-5.5" });
  assert.notDeepEqual(await ask("agents.list"), before);
  await ask("agents.update", { agentId: "night-owl", name: "Early Bird", emoji: "" });
  await ask("agent.identity.get", { agentId: "night-owl" });
  await ask("agents.avatar.generate", { agentId: "night-owl", prompt: "An owl" });
  await ask("agents.delete", { agentId: "night-owl" });
  assert.deepEqual(await ask("agents.list"), before);
});

test("files of an agent", async () => {
  const [file] = list(await ask("agents.files.list", { agentId: "main" }), "files");
  const name = String(file?.name);
  await ask("agents.files.set", { agentId: "main", name, content: "# Changed\n" });
  const read = await ask("agents.files.get", { agentId: "main", name });
  assert.match(JSON.stringify(read), /# Changed/u);
  const entries = list(await ask("agents.workspace.list", { agentId: "main" }), "entries");
  const plain = entries.find((entry) => entry.kind === "file");
  await ask("agents.workspace.get", { agentId: "main", path: String(plain?.path) });
});

test("configuration", async () => {
  const { hash } = await mock.ask("config.get");
  await ask("config.patch", {
    raw: JSON.stringify({ logging: { level: "debug" } }),
    baseHash: String(hash),
  });
  const { config } = await mock.ask("config.get");
  assert.match(JSON.stringify(config), /"level":"debug"/u);
  await ask("config.openFile");
});

test("tools", async () => {
  await ask("tools.catalog", { agentId: "main" });
  await ask("tools.effective", { agentId: "main", sessionKey: "agent:main:main" });
});

test("the GitHub account of an agent", async () => {
  const target = { agentId: "main", selectedScope: "agent" };
  const before = await ask("tools.github.status", target);
  const start = { agentId: "main", scope: "agent" };
  const cancelled = await ask("tools.github.authorize.start", start);
  await ask("tools.github.authorize.cancel", { requestId: cancelled.requestId });
  const { requestId } = await ask("tools.github.authorize.start", start);
  await until("tools.github.authorize.poll", { requestId }, ({ status }) => status === "success");
  assert.match(JSON.stringify(await ask("tools.github.status", target)), /"agent-override"/u);
  await ask("tools.github.configure", { ...start, mode: "inherit" });
  assert.deepEqual(await ask("tools.github.status", target), before);
});

test("sessions", async () => {
  const key = "agent:forge:sample-1";
  const patched = await mock.ask("sessions.patch", { key, label: "Renamed" });
  assert.match(JSON.stringify(patched), /"Renamed"/u);
  const keys = async () => names(await mock.ask("sessions.list"), "sessions", "key");
  assert.ok((await keys()).includes(key));
  assert.equal((await ask("sessions.delete", { key })).deleted, true);
  assert.ok(!(await keys()).includes(key));
  assert.equal((await ask("sessions.delete", { key })).deleted, false);
});

test("skills", async () => {
  await ask("skills.categories");
  await ask("skills.search", { query: "github" });
  await ask("skills.detail", { slug: "github-helper" });
  await ask("skills.securityVerdicts", { agentId: "main" });
  await ask("skills.files.get", {
    agentId: "main",
    path: "/mock/workspace/skills/triage/SKILL.md",
  });
  await ask("skills.install", { source: "clawhub", slug: "github-helper" });
  await ask("skills.skillCard", { agentId: "main", skillKey: "github-helper" });
  await ask("skills.update", { skillKey: "triage", enabled: false });
  const skills = list(await ask("skills.status", { agentId: "main" }), "skills");
  assert.ok(skills.some(({ skillKey }) => skillKey === "github-helper"));
  assert.equal(skills.find(({ skillKey }) => skillKey === "triage")?.disabled, true);
});

test("one plugin of the catalog", async () => {
  const items = list(await ask("plugins.catalog.browse"), "items");
  for (const { id } of [...items, { id: "memory-wiki" }]) await ask("plugins.catalog.get", { id });
  await assert.rejects(ask("plugins.catalog.get", { id: "unknown" }), /not found/u);
});

test("portals", async () => {
  const opened = await ask("portal.open", { port: 5173, title: "Preview" });
  const id = String(list(await ask("portal.list"), "portals").at(-1)?.id);
  assert.match(JSON.stringify(opened), new RegExp(id, "u"));
  await ask("portal.close", { id });
  assert.ok(!names(await ask("portal.list"), "portals", "id").includes(id));
});

test("secrets", async () => {
  const before = await ask("secrets.store.list");
  const expectedOwnerId = String(before.ownerId);
  const name = "TEST_TOKEN";
  const written = await ask("secrets.store.set", {
    expectedOwnerId,
    name,
    value: "not-a-real-token",
    kind: "secret",
  });
  assert.doesNotMatch(JSON.stringify(written), /not-a-real-token/u);
  await ask("secrets.store.allowedHosts", {
    expectedOwnerId,
    name,
    allowedHosts: ["api.example.test"],
  });
  const after = await ask("secrets.store.list");
  assert.doesNotMatch(JSON.stringify(after), /not-a-real-token/u);
  assert.match(JSON.stringify(after), /api\.example\.test/u);
  await ask("secrets.store.delete", { expectedOwnerId, name });
  assert.deepEqual(await ask("secrets.store.list"), before);
});

test("templates", async () => {
  const packageName = "@openclaw/release-captain";
  const source = { packageName, version: "1.2.0" };
  await ask("templates.catalog.search", { overview: true });
  await ask("templates.catalog.detail", { packageName });
  await ask("templates.catalog.preview", {
    packageName,
    version: "1.2.0",
    kind: "instruction",
    name: "SOUL.md",
  });
  const plan = await ask("templates.add.plan", { source });
  await ask("templates.add.apply", {
    source,
    agentId: "release-captain",
    planIntegrity: String(plan.planIntegrity),
  });
  await ask("templates.add.status", { requestId: "test-request", agentId: "release-captain" });
  assert.deepEqual(names(await ask("templates.status"), "records", "agentId"), ["release-captain"]);
  assert.ok(names(await ask("agents.list"), "agents", "id").includes("release-captain"));
});

test("templates of one's own", async () => {
  const { draftId } = await ask("templates.drafts.create", { agentId: "main" });
  const target = { agentId: "main", draftId };
  await ask("templates.drafts.read", target);
  const choices = { name: "daily-brief", description: "Every morning.", excluded: [] };
  const review = await ask("templates.drafts.review", { ...target, choices });
  assert.equal(review.name, "daily-brief");
  const signIn = { ...target, sourceSessionKey: "agent:main:main" };
  assert.equal(
    (await ask("templates.drafts.signIn", { ...signIn, action: "status" })).status,
    "required",
  );
  const { requestId } = await ask("templates.drafts.signIn", { ...signIn, action: "start" });
  await until(
    "templates.drafts.signIn",
    { ...signIn, action: "poll", requestId },
    ({ status }) => status === "connected",
  );
  await ask("templates.drafts.publish", { ...target, reviewToken: review.reviewToken });
  assert.match(JSON.stringify(await ask("templates.drafts.review", target)), /"published"/u);

  const agentId = "forge";
  const { paths } = await ask("templates.scripts.list", { agentId });
  assert.ok(Array.isArray(paths));
  const script = { agentId, path: String(paths[0]) };
  const { reviewToken } = await ask("templates.scripts.review", script);
  await ask("templates.scripts.enable", { ...script, reviewToken });
  assert.equal((await ask("templates.scripts.review", script)).enabled, true);
});

test("people", async () => {
  const { profileId } = await ask("users.create", { displayName: "Test Person" });
  await ask("users.setRole", { profileId, role: "operator" });
  await ask("users.setDisplayName", { profileId, displayName: "Tess" });
  await ask("users.linkEmail", { email: "tess@example.test", targetProfileId: profileId });
  await ask("users.setAvatar", {
    profileId,
    mime: "image/png",
    avatarBase64:
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  });
  const person = list(await ask("users.list"), "profiles").find(({ id }) => id === profileId);
  assert.equal(person?.displayName, "Tess");
  assert.equal(person?.effectiveRole, "operator");
  assert.deepEqual(person?.emails, ["tess@example.test"]);

  const identity = { channelId: "telegram", accountId: "main", senderId: "@tess_example" };
  await ask("users.linkChannelIdentity", { profileId, identity });
  assert.equal(list(await ask("users.listChannelIdentities", { profileId }), "links").length, 1);
  await ask("users.unlinkChannelIdentity", { profileId, identity });
  assert.equal(list(await ask("users.listChannelIdentities", { profileId }), "links").length, 0);

  await ask("users.merge", { sourceProfileId: profileId, targetProfileId: "presence-colin" });
  const merged = list(await ask("users.list"), "profiles").find(({ id }) => id === profileId);
  assert.ok(!merged || merged.mergedInto === "presence-colin");
});

test("own accounts", async () => {
  const profileId = "presence-riley";
  await ask("users.channelIdentity", { action: "status" });
  const accounts = list(await ask("users.listModelAccounts", {}), "accounts");
  const other = accounts.find((entry) => entry.selected === false);
  const authProfileId = String(other?.authProfileId);
  await ask("users.selectModelAccount", { authProfileId });
  assert.ok(
    names(await ask("users.listAuthLinks", { profileId }), "links", "authProfileId").includes(
      authProfileId,
    ),
  );
  await ask("users.linkAuthProfile", { profileId, authProfileId });
  await ask("users.unlinkAuthProfile", { profileId, provider: String(other?.provider) });

  await ask("users.authConnect.catalog", { profileId });
  const start = { profileId, provider: "openai", method: "browser" };
  const { connectId } = await ask("users.authConnect.start", start);
  await ask("users.authConnect.status", { profileId, connectId });
  await ask("users.authConnect.cancel", { profileId, connectId });
  const again = await ask("users.authConnect.start", start);
  await ask("users.authConnect.answer", {
    profileId,
    connectId: again.connectId,
    stepId: "code",
    value: "test",
  });

  const { hash } = await ask("users.personalFile.get", { agentId: "main" });
  await ask("users.personalFile.set", { agentId: "main", content: "# Me\n", expectedHash: hash });
  assert.equal((await ask("users.personalFile.get", { agentId: "main" })).content, "# Me\n");
});

test("the GitHub account of a person", async () => {
  const cancelled = await ask("users.github.authorize.start");
  await ask("users.github.authorize.cancel", { requestId: cancelled.requestId });
  const { requestId } = await ask("users.github.authorize.start");
  await until("users.github.authorize.poll", { requestId }, ({ status }) => status === "success");
  assert.match(JSON.stringify(await ask("users.github.status")), /"connected"/u);
  await ask("users.github.publishingPreference", { allowConversationalPublishing: true });
  await ask("users.github.disconnect");
  assert.doesNotMatch(JSON.stringify(await ask("users.github.status")), /"connected"/u);
});

test("OpenClaw ID", async () => {
  await ask("openclawId.status");
  await ask("openclawId.account", { action: "link_status" });
  // The answer is null, which this client gives as an empty object.
  assert.deepEqual(await mock.ask("openclawId.formerPeople"), {});
  asked.add("openclawId.formerPeople");
  const inventory = () => ask("openclawId.membership", { action: "list" });
  const change = async (more: Json) => {
    const { revision, digest } = await inventory();
    return ask("openclawId.membership", { ...more, revision, digest });
  };
  const members = list(await inventory(), "members").length;
  // A waiting request opens a dialog on every page, so there is none at the start.
  assert.doesNotMatch(JSON.stringify(await inventory()), /"pending"/u);
  const audience = { kind: "email", value: "kim@example.test" };
  const { inviteId } = await change({ action: "inviteMember", audience, role: "viewer" });
  const waiting = (answer: Json) =>
    list(answer, "invites").find((invite) => invite.inviteId === inviteId)?.pending;
  const asks = await until("openclawId.membership", { action: "list" }, (answer) =>
    Boolean(waiting(answer)),
  );
  await change({ action: "approve", inviteId, code: (waiting(asks) as Json).code });
  const joined = list(await inventory(), "members");
  assert.equal(joined.length, members + 1);
  await change({ action: "removeMember", accountId: joined.at(-1)?.accountId });
  assert.equal(list(await inventory(), "members").length, members);
});

test("updates", async () => {
  await ask("update.status");
  await ask("update.hold");
  const runs = list(await ask("update.runs.list"), "runs");
  const attemptId = String(runs.find(({ status }) => status === "failed")?.runId);
  await ask("update.runs.get", { runId: attemptId, debugReport: true });
  const { previewDigest } = await ask("update.report", { action: "preview", attemptId });
  await ask("update.report", { action: "submit", attemptId, previewDigest });
  await ask("update.run");
  await until("update.runs.list", {}, (answer) => {
    const now = list(answer, "runs");
    return now.length > runs.length && now[0]?.phase === "finished";
  });
});

test("storage", async () => {
  await ask("backup.status");
  const maintenance = (answer: Json) => answer.maintenance as Json;
  assert.equal(maintenance(await ask("sessions.storage.run")).running, true);
  const done = await until(
    "sessions.storage.status",
    {},
    (answer) => maintenance(answer).running === false,
  );
  assert.ok(Number(maintenance(done).archivedTranscripts) > 0);
  const [location] = list(await ask("storage.locations.list"), "locations");
  await ask("storage.locations.probe", { name: String(location?.name) });
});

test("memory", async () => {
  await ask("doctor.memory.status", { agentId: "main" });
  await ask("memory.knowledgeImport.start", { agentId: "main" });
  const preview = await ask("memory.sessionBackfill.preview.markdown", { agentId: "main" });
  await ask("memory.sessionBackfill.apply.markdown", { agentId: "main", limitDays: 2 });
  const rest = await ask("memory.sessionBackfill.preview.markdown", { agentId: "main" });
  assert.equal(Number(rest.days), Number(preview.days) - 2);
  await ask("memory.sessionBackfill.rollback.markdown", { agentId: "main" });
  assert.deepEqual(
    await ask("memory.sessionBackfill.preview.markdown", { agentId: "main" }),
    preview,
  );

  const plan = await ask("migrations.memory.plan", { agentId: "main" });
  const [provider] = list(plan, "providers");
  assert.ok(provider);
  await ask("migrations.memory.apply", {
    idempotencyKey: "test-key",
    agentId: "main",
    providerId: String(provider.providerId),
    planFingerprint: String(provider.planFingerprint),
    itemIds: names(provider, "items", "id"),
  });
  assert.notDeepEqual(await ask("migrations.memory.plan", { agentId: "main" }), plan);

  const [cluster] = list(await ask("wiki.overview"), "clusters");
  const [page] = list(cluster ?? {}, "items");
  await ask("wiki.get", { lookup: String(page?.pagePath) });
  await ask("wiki.importInsights");
});

test("usage", async () => {
  const usage = await ask("sessions.usage", { range: "30d", includeContextWeight: true });
  const [session] = list(usage, "sessions");
  const key = String(session?.key);
  await ask("sessions.usage", { key, includeContextWeight: true });
  await ask("sessions.usage.timeseries", { key });
  await ask("sessions.usage.logs", { key, limit: 20 });
});

test("setup of models", async () => {
  await ask("openclaw.setup.options");
  await ask("openclaw.setup.detect");
  await ask("openclaw.setup.activate.start", {
    sessionId: "setup-1",
    kind: "api-key",
    authChoice: "mistral-api-key",
    apiKey: "not-a-real-key",
  });
  assert.equal((await ask("openclaw.setup.verify")).modelRef, "mistral/mistral-large");
  assert.doesNotMatch(JSON.stringify(await ask("models.authStatus")), /not-a-real-key/u);
  await ask("openclaw.setup.runtime.start", {
    sessionId: "setup-2",
    agentId: "main",
    runtimeId: "codex",
    configPatch: { agents: { defaults: { thinkingDefault: "high" } } },
  });
  assert.equal((await ask("wizard.status", { sessionId: "setup-2" })).status, "done");

  const sessionId = "setup-3";
  const first = await ask("openclaw.setup.prepare.start", { sessionId, authChoice: "ollama" });
  const answerTo = (answer: Json, value: unknown) =>
    ask("wizard.next", { sessionId, answer: { stepId: (answer.step as Json).id, value } });
  const second = await answerTo(first, "http://127.0.0.1:11434");
  const last = await answerTo(second, "qwen3:8b");
  assert.equal(last.done, true);

  await ask("openclaw.setup.auth.start", { sessionId: "setup-4", authChoice: "openai-oauth" });
  await ask("wizard.cancel", { sessionId: "setup-4" });
  assert.equal((await ask("wizard.status", { sessionId: "setup-4" })).status, "cancelled");
});

test("a wizard of the original mock still runs", async () => {
  const start = await mock.ask("wizard.start", { flow: "channels" });
  assert.equal(start.done, false);
  const { sessionId, step } = start;
  assert.ok(step);
  const next = await mock.ask("wizard.next", { sessionId });
  assert.notDeepEqual(next, {});
});

test("accounts of models", async () => {
  const provider = "openai";
  const profileId = "openai:test";
  await ask("models.authSetApiKey", { provider, profileId, apiKey: "not-a-real-key" });
  await ask("models.authProfileRename", { profileId, displayName: "Tests" });
  await ask("models.authOrderSet", { provider, profileIds: [profileId] });
  await ask("models.probe", { provider });
  const profiles = async () => {
    const entry = list(await ask("models.authStatus"), "providers").find(
      (known) => known.provider === provider,
    );
    return list(entry ?? {}, "profiles");
  };
  assert.equal(
    (await profiles()).find((profile) => profile.profileId === profileId)?.displayName,
    "Tests",
  );
  await ask("models.authLogout", { provider, profileIds: [profileId] });
  assert.ok(!(await profiles()).some((profile) => profile.profileId === profileId));
  await ask("models.authLogin", { sessionId: "login-1", provider: "github-copilot" });

  await ask("ollama.pull.search", { query: "qwen" });
  const pull = ask("ollama.pull.start", { pullId: "pull-1", provider: "ollama", model: "qwen3:8b" });
  await ask("ollama.pull.cancel", { pullId: "pull-1" });
  assert.equal((await pull).outcome, "cancelled");
});

test("devices", async () => {
  const before = await ask("device.pair.list");
  const [request] = list(before, "pending");
  const deviceId = String(request?.deviceId);
  await ask("device.pair.approve", { requestId: String(request?.requestId) });
  await ask("device.pair.rename", { deviceId, label: "Travel laptop" });
  await ask("device.token.rotate", { deviceId, role: "operator" });
  await ask("device.token.revoke", { deviceId, role: "operator" });
  const after = await ask("device.pair.list");
  assert.equal(list(after, "pending").length, 0);
  assert.equal(list(after, "paired").at(-1)?.displayName, "Travel laptop");
  await ask("device.pair.remove", { deviceId });
  assert.deepEqual(
    names(await ask("device.pair.list"), "paired", "deviceId"),
    names(before, "paired", "deviceId"),
  );
  await assert.rejects(mock.ask("device.pair.reject", { requestId: "gone" }));
  asked.add("device.pair.reject");
  asked.add("device.pair.setupStatus");

  const nodes = list(await ask("node.list"), "nodes");
  const [node] = nodes;
  await ask("node.update", { nodeId: String(node?.nodeId) });
  const waiting = nodes.find((entry) => entry.pendingRequestId);
  assert.ok(waiting);
  await ask("node.pair.approve", { requestId: String(waiting.pendingRequestId) });
  assert.ok(!list(await ask("node.list"), "nodes").some((entry) => entry.pendingRequestId));
  await assert.rejects(mock.ask("node.pair.reject", { requestId: "gone" }));
  asked.add("node.pair.reject");
  await ask("node.pair.remove", { nodeId: String(node?.nodeId) });
  assert.equal(list(await ask("node.list"), "nodes").length, nodes.length - 1);
});

test("projects and worktrees", async () => {
  const before = await ask("projects.list");
  const added = await ask("projects.add", { gitUrl: "https://github.com/openclaw-mock/homelab.git" });
  await ask("projects.rename", { projectId: added.id, name: "Home" });
  assert.ok(names(await ask("projects.list"), "projects", "displayName").includes("Home"));
  await ask("projects.remove", { id: added.id });
  assert.deepEqual(await ask("projects.list"), before);
  await ask("projects.register", { path: "/Users/demo/Projects/tools" });
  await ask("projects.searchRemote", { query: "homelab" });

  const [worktree] = list(await ask("worktrees.list"), "worktrees");
  const repoRoot = String(worktree?.repoRoot);
  await ask("worktrees.branches", { repoRoot, includeRepositoryStatus: true });
  const { id } = await ask("worktrees.create", { repoRoot, name: "test-tree" });
  await ask("worktrees.remove", { id });
  const removed = list(await ask("worktrees.list"), "worktrees").find((entry) => entry.id === id);
  assert.ok(removed?.removedAt);
  await ask("worktrees.restore", { id });
  await ask("worktrees.gc");
  await ask("worktrees.sessionOwners", { keys: ["agent:main:main"] });
});

test("meetings", async () => {
  await ask("transcripts.status");
  const meetings = list(await ask("transcripts.list"), "sessions");
  const meeting = meetings.find(({ hasSummary }) => hasSummary === false);
  const selector = String(meeting?.selector);
  await ask("transcripts.summarize", { selector });
  const read = await ask("transcripts.get", { selector, includeUtterances: true, limit: 20 });
  assert.ok(read.summary);
  const next = await ask("transcripts.get", {
    selector,
    includeUtterances: true,
    limit: 20,
    cursor: read.nextCursor,
  });
  assert.notDeepEqual(next.utterances, read.utterances);
  await ask("transcripts.export", { selector, format: "markdown" });
  await ask("transcripts.export", { selector, format: "jsonl" });
});

test("cloud environments", async () => {
  const before = list(await ask("environments.list"), "environments").length;
  const project = { profileId: "aws", projectPath: "/Users/demo/Projects/tools" };
  const { environmentId } = await ask("environments.prepare", project);
  assert.equal(list(await ask("environments.list"), "environments").length, before + 1);
  await ask("environments.status", { environmentId });
  await ask("environments.destroy", { environmentId });
  assert.equal(list(await ask("environments.list"), "environments").length, before);
  const images = async () => list(await ask("crabbox.images.list"), "images");
  const checkpointId = String((await images())[0]?.checkpointId);
  await ask("crabbox.images.pin", { checkpointId, pinned: true });
  assert.ok((await images())[0]?.pinned);
  const older = await ask("crabbox.images.rollback", { checkpointId });
  assert.notEqual(older.checkpointId, checkpointId);
  await ask("crabbox.images.delete", { checkpointId: older.checkpointId });
  assert.equal((await images()).length, 1);
});

test("approvals and questions", async () => {
  const id = "mock-approval";
  const history = list(await ask("approval.history"), "items").length;
  await ask("approval.get", { id });
  await assert.rejects(mock.ask("approval.get", { id: "gone" }), {
    code: "INVALID_REQUEST",
    details: { reason: "APPROVAL_NOT_FOUND" },
  });
  const resolve = { id, kind: "exec", decision: "deny" };
  assert.equal((await ask("approval.resolve", resolve)).applied, true);
  assert.equal((await ask("approval.resolve", resolve)).applied, false);
  assert.equal(list(await ask("approval.history"), "items").length, history + 1);

  const [grant] = list(await ask("exec.approval.grants.list"), "grants");
  await ask("exec.approval.grants.revoke", { grantId: grant?.grantId });
  assert.ok(list(await ask("exec.approval.grants.list"), "grants")[0]?.revokedAtMs);

  const [question] = list(await ask("question.list"), "questions");
  const [first] = list(question ?? {}, "questions");
  const answers = { answers: { [String(first?.questionId)]: ["Submit"] } };
  await ask("question.resolve", { id: question?.id, answers });
  assert.equal(list(await ask("question.list"), "questions").length, 0);
  const { question: answered } = await ask("question.get", { id: question?.id });
  assert.equal((answered as Json).status, "answered");
});

test("machines, voice, notifications, automations and MCP", async () => {
  await ask("systems.history", { windowMs: 900_000 });
  await ask("voicewake.set", { triggers: ["molty"] });
  assert.deepEqual(await ask("voicewake.get"), { triggers: ["molty"] });
  await ask("tts.status");
  await ask("talk.config");
  await ask("conversations.list", { agentId: "main" });

  const endpoint = "https://push.example.test/1";
  await ask("push.web.vapidPublicKey");
  await ask("push.web.subscribe", { endpoint, keys: { p256dh: "test", auth: "test" } });
  const { user } = await ask("push.web.preferences.get", { endpoint });
  await ask("push.web.preferences.set", {
    endpoint,
    scope: "user",
    preferences: { ...(user as Json), detailLevel: "private" },
  });
  assert.match(
    JSON.stringify(await ask("push.web.preferences.get", { endpoint })),
    /"detailLevel":"private"/u,
  );
  await ask("push.web.test");
  await ask("push.web.unsubscribe", { endpoint });

  const id = "mock-cron-release-digest";
  const { currentRevision } = await ask("cron.scratch.get", { id });
  await ask("cron.scratch.set", { id, content: "New", expectedRevision: currentRevision });
  const late = { id, content: "Late", expectedRevision: currentRevision };
  assert.equal((await ask("cron.scratch.set", late)).ok, false);

  const approvals = await ask("exec.approvals.get");
  const file = { version: 1, defaults: { security: "deny" } };
  await ask("exec.approvals.set", { file, baseHash: approvals.hash });
  assert.deepEqual((await ask("exec.approvals.get")).file, file);

  await ask("mcp.authLogin", { serverName: "github" });
  assert.doesNotMatch(JSON.stringify(await ask("mcp.authStatus")), /requires-authorization/u);
  await ask("mcp.authLogout", { serverName: "github" });
  await ask("mcp.events.list", { serverName: "github" });
});

test("logbook", async () => {
  const before = await ask("logbook.status");
  assert.equal(before.capturePaused, false);
  const day = String(before.today);
  const { cards, stats } = await ask("logbook.timeline", { day });
  assert.equal((cards as Json[]).length, before.todayCards);
  assert.ok(Number((stats as Json).trackedMs) > Number((stats as Json).distractionMs));
  const picture = (cards as Json[]).find((card) => card.keyframeId !== undefined);
  const { base64, format } = await ask("logbook.frame", { frameId: picture?.keyframeId });
  assert.equal(format, "svg+xml");
  assert.match(Buffer.from(String(base64), "base64").toString(), /^<svg /u);
  assert.equal((await ask("logbook.capture.set", { paused: true })).capturePaused, true);
  assert.equal((await ask("logbook.status")).capturePaused, true);
  assert.match(String((await ask("logbook.standup", { day })).text), /^### Done/u);
  assert.match(
    String((await ask("logbook.ask", { day, question: "When was the design meeting?" })).answer),
    /Design meeting/u,
  );
  assert.deepEqual(await ask("logbook.analyze.now"), { started: true });
  assert.equal((await ask("logbook.analyze.now")).started, false);
  const done = await until("logbook.status", {}, (status) => status.analysisRunning === false);
  assert.equal(done.todayCards, Number(before.todayCards) + 1);
  assert.equal(done.pendingFrames, 0);
  const empty = await ask("logbook.timeline", { day: "2020-01-01" });
  assert.deepEqual(empty.cards, []);
});

test("boards", async () => {
  const sessionKey = "agent:main:main";
  const widgetOf = (board: Json, name: string): Json => {
    const widget = list(board, "widgets").find((entry) => entry.name === name);
    assert.ok(widget, name);
    return widget;
  };
  const before = await ask("board.get", { sessionKey });
  const status = widgetOf(before, "release-status");
  assert.equal(typeof status.sandboxPort, "number");
  const sandbox = await fetch(`http://127.0.0.1:${status.sandboxPort}${status.sandboxUrl}`);
  assert.match(String(sandbox.headers.get("content-security-policy")), /default-src/u);
  assert.equal((await fetch(`http://127.0.0.1:${status.sandboxPort}/`)).status, 404);

  const resize = { kind: "widget_resize", name: "release-status", sizeW: 12, sizeH: 2 };
  const changed = await ask("board.update", { sessionKey, ops: [resize] });
  assert.equal(widgetOf(changed, "release-status").sizeW, 12);
  const gone = { kind: "widget_remove", name: "gone" };
  await assert.rejects(mock.ask("board.update", { sessionKey, ops: [gone] }), /not found/u);

  // A widget that asks for something has no address before it is allowed.
  const asking = widgetOf(before, "forecast");
  assert.equal(asking.grantState, "pending");
  assert.equal(asking.frameUrl, undefined);
  const { instanceId, name, revision } = asking;
  await ask("board.widget.grant", { sessionKey, name, revision, instanceId, decision: "granted" });
  const granted = widgetOf(await ask("board.get", { sessionKey }), "forecast");
  const ticket = String(granted.viewTicket);
  await ask("board.event", { ticket, payload: { seen: true } });
  const authorization = await ask("board.prompt.authorize", { ticket });
  assert.equal(authorization.confirmationRequired, true);
  await ask("board.data.read", { ticket, bindingId: "health" });
  await ask("board.action", { ticket, action: "health" });
  await assert.rejects(mock.ask("board.action", { ticket, action: "other" }), /not granted/u);
  await assert.rejects(mock.ask("board.event", { ticket: "other", payload: 1 }), /ticket/u);

  const seats = widgetOf(before, "seating-plan");
  const view = { sessionKey, name: seats.name, revision: 1, instanceId: seats.instanceId };
  await ask("board.widget.appView", view);

  const other = { sessionKey: "agent:main:other" };
  assert.deepEqual((await ask("board.get", other)).widgets, []);
  const { docId, ...shown } = { docId: "release-status", ...other };
  const content = { kind: "canvas-doc", docId };
  const added = await ask("board.widget.put", { ...shown, name: "copy", content });
  assert.equal(added.resolvedWidgetName, "copy");
  assert.match(String((await ask("canvas.document.view", { docId })).html), /Release status/u);
  await assert.rejects(mock.ask("canvas.document.view", { docId: "gone" }), /unavailable/u);
});

after(() => {
  const described = [...asked].filter((method) => resultSchema(schemas, method));
  assert.ok(described.length > 100, "the schemas of the protocol are found by name");
  const missed = Object.keys(mock.answers).filter((method) => !asked.has(method));
  assert.deepEqual(missed, [], "every answer of this folder is checked");
});
