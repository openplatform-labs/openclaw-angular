import { TestBed } from "@angular/core/testing";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { expect, it, vi, type Mock } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createMutationRunner } from "../../../pages/agents/state/testing/github-identity-harness";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import {
  createConnectionsContext,
  disconnected,
  personalStatus,
  statusFor,
  statusRequest,
  systemFacts,
  type StatusParams,
} from "../testing/connections-fixture";
import { innerInput, mount, type } from "../testing/view-queries";
import { GitHubConnectionsView } from "./github-connections-view";

prepareJsdomForCarbon();

const connectedStatus = {
  personal: { ...disconnected, state: "connected", account: { login: "personal-account" } },
  system: systemFacts,
};
const TOKEN = "app-settings-secret-input input";
const AUTHOR = "Commit author name (optional)";

function open(
  scopes: readonly string[],
  profileId: string | null,
  request: Mock,
  config: Record<string, unknown> | null = null,
) {
  const source = createConnectionsContext(scopes, profileId, request, config);
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: source.context }],
  });
  const view = mount(GitHubConnectionsView);
  const { text } = view;
  return {
    ...source,
    ...view,
    until: (assertion: () => void) =>
      vi.waitFor(() => {
        TestBed.tick();
        assertion();
      }),
    connection: (scope: string) => view.get(`[data-github-connection="${scope}"]`),
    agent: (id: string) => view.get(`[data-agent-id="${id}"]`),
    has: (scope: Element | null, present: string[], absent: string[] = []) => {
      for (const part of present) {
        expect(text(scope)).toContain(part);
      }
      for (const part of absent) {
        expect(text(scope)).not.toContain(part);
      }
    },
    press(name: string): void {
      view.button(name).click();
      TestBed.tick();
    },
    emit(next: Parameters<typeof source.emit>[0]): void {
      source.emit(next);
      TestBed.tick();
    },
  };
}

it("keeps a draft through a reconnect, and drops it for another person", async () => {
  const config = { tools: { github: { gitAuthor: { name: "Configured author" } } } };
  const view = open(["operator.admin"], "profile-a", statusRequest(), config);
  await view.until(() => expect(view.button("Change shared agent account").disabled).toBe(false));
  view.press("Change shared agent account");
  view.press("Use a PAT instead");
  await view.until(() => expect(innerInput(view.field(AUTHOR)!).value).toBe("Configured author"));
  type(view.get<HTMLInputElement>(TOKEN), "synthetic-pat-draft");
  type(innerInput(view.field(AUTHOR)!), "Draft author");
  TestBed.tick();

  view.emit({ phase: "reconnecting" });
  expect(view.field(AUTHOR)).toMatchObject({ value: "Draft author", disabled: true });
  expect(view.get<HTMLInputElement>(TOKEN).value).toBe("synthetic-pat-draft");
  view.emit({
    phase: "connected",
    selfUser: undefined,
    hello: gatewayHelloForMethods([], ["operator.admin"]),
  });
  expect(view.field(AUTHOR)?.value).toBe("Draft author");
  view.emit({ selfUser: { id: "profile-a" } });
  await view.until(() => expect(view.field(AUTHOR)?.disabled).toBe(false));
  expect(view.field(AUTHOR)?.value).toBe("Draft author");

  view.emit({ selfUser: { id: "profile-b" } });
  expect(view.query("[data-github-setup]")).toBeNull();
  expect(view.query(TOKEN)).toBeNull();
});

it("hides an admin's accounts and closes setup when the access ends", async () => {
  const view = open(
    ["operator.admin"],
    "profile-a",
    statusRequest({ ...systemFacts, account: { login: "admin-only-account" } }),
  );
  await view.until(() => view.has(view.agent("main"), ["@admin-only-account"]));
  view.press("Change shared agent account");
  expect(view.query("[data-github-setup]")).not.toBeNull();
  view.emit({ hello: gatewayHelloForMethods([], ["operator.read"]) });
  expect(view.query("[data-github-setup]")).toBeNull();
  expect(view.query("[data-agent-id]")).toBeNull();
  await view.until(() => view.has(view.connection("system"), ["Managed by admins"]));
  view.has(view.element, [], ["@admin-only-account", "Change shared agent account"]);
});

it("shows the accounts of the agents to an admin without a personal profile", async () => {
  const request = statusRequest();
  const view = open(["operator.admin"], null, request);
  await view.until(() => view.has(view.agent("research"), ["@system-account"]));
  view.has(view.connection("personal"), ["Personal sign-in required"], ["Connect My GitHub"]);
  view.has(view.connection("system"), [
    "Shared agent account",
    "Agents without their own account, including their dashboards and Publish PR",
  ]);
  expect(request).not.toHaveBeenCalledWith("users.github.status", {});
});

it("lists every agent's account and opens setup under only the chosen agent", async () => {
  const ownAccount = {
    ...systemFacts,
    source: "agent-override" as const,
    credentialKind: "managed-pat" as const,
    account: { login: "research-bot" },
  };
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "users.github.status"
      ? personalStatus
      : statusFor(params, params?.agentId === "research" ? ownAccount : systemFacts),
  );
  const view = open(["operator.admin"], "profile-a", request, {
    agents: { entries: { research: { tools: { github: { mode: "managed" } } } } },
  });
  await view.until(() => view.has(view.agent("research"), ["@research-bot"]));
  await view.until(() => view.has(view.agent("main"), ["@system-account"]));
  view.has(view.connection("system"), ["@system-account", "Change for 1 agent"]);
  view.has(
    view.agent("main"),
    ["Clawd", "Uses the shared agent account", "Give Clawd its own GitHub account"],
    ["Use the shared agent account for Clawd"],
  );
  view.has(
    view.agent("research"),
    [
      "Research",
      "Own account · Personal access token",
      "Change the GitHub account for Research",
      "Use the shared agent account for Research",
    ],
    ["Give Research its own GitHub account"],
  );
  expect(view.agent("research").querySelector(".settings-row")?.id).toBe(
    "profile.github.agents.research",
  );
  const give = "Give Clawd its own GitHub account";
  await view.until(() => expect(view.button(give).disabled).toBe(false));
  view.press(give);
  view.has(view.agent("main"), ["Own account for Clawd", "Only Clawd changes."]);
  expect(view.agent("main").querySelector("[data-github-setup]")).not.toBeNull();
  expect(view.agent("research").querySelector("[data-github-setup]")).toBeNull();
  view.press("Close");
  expect(view.query("[data-github-setup]")).toBeNull();
});

it("shows one failure of the status, and tries again without another sign-in", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("GitHub status temporarily unavailable"))
    .mockResolvedValue(connectedStatus);
  const view = open(["operator.read"], "profile-a", request);
  await view.until(() =>
    expect(view.query("[role=alert]")?.textContent).toContain("temporarily unavailable"),
  );
  const unknown = "Couldn’t load GitHub account status.";
  view.has(view.connection("personal"), [unknown], ["Connect My GitHub", "Disconnected"]);
  view.has(view.connection("system"), [unknown], ["Change shared agent account"]);
  view.press("Manage accounts");
  expect(view.query("[data-github-setup]")).not.toBeNull();
  expect(view.all("[role=alert]")).toHaveLength(1);
  view.press("Retry");
  await view.until(() => view.has(view.connection("personal"), ["@personal-account"]));
  expect(request.mock.calls).toEqual([
    ["users.github.status", {}],
    ["users.github.status", {}],
  ]);
  expect(view.query("[role=alert]")).toBeNull();
  view.has(view.element, ["Change My GitHub"]);
});

it("blocks every connection while a token is being stored", async () => {
  const stored = createDeferredCore<{ ok: boolean }>();
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "secrets.store.set"
      ? stored.promise
      : method === "users.github.status"
        ? personalStatus
        : statusFor(params),
  );
  const view = open(["operator.admin"], "profile-a", request);
  view.runtimeConfig.runExternalMutation.mockImplementation(
    createMutationRunner(view.context.gateway.snapshot.client!),
  );
  await view.until(() => expect(view.button("Change shared agent account").disabled).toBe(false));
  view.press("Change shared agent account");
  view.press("Use a PAT instead");
  type(view.get<HTMLInputElement>(TOKEN), "synthetic-pending-pat");
  TestBed.tick();
  view.press("Save account");
  await view.until(() => expect(view.button("Saving…").disabled).toBe(true));
  expect(view.button("Verify").disabled).toBe(true);
  expect(view.button("Change shared agent account").disabled).toBe(true);
  stored.resolve({ ok: true });
  await view.until(() => expect(view.button("Verify").disabled).toBe(false));
});

it("opens setup under the connection it changes, with that connection's own actions", async () => {
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "users.github.status" ? connectedStatus : statusFor(params),
  );
  const view = open(["operator.admin"], "profile-a", request);
  await view.until(() => view.has(view.element, ["@personal-account", "@system-account"]));
  view.has(view.element, [], ["Disconnect My GitHub", "Use GitHub CLI", "Manage accounts"]);
  await view.until(() => expect(view.button("Change My GitHub").disabled).toBe(false));

  view.press("Change My GitHub");
  view.has(view.connection("personal"), ["Disconnect My GitHub"], ["Use GitHub CLI"]);
  view.press("Change shared agent account");
  expect(view.connection("personal").querySelector("[data-github-setup]")).toBeNull();
  view.has(view.connection("system"), ["Use GitHub CLI"], ["Disconnect My GitHub"]);
  view.press("Close");
  expect(view.query("[data-github-setup]")).toBeNull();
});

it("keeps the choice for publishing while it is saved, and goes back when that fails", async () => {
  const saves = [createDeferredCore<unknown>(), createDeferredCore<unknown>()];
  const answers = [...saves];
  const request = vi.fn(async (method: string, params?: StatusParams) =>
    method === "users.github.publishingPreference"
      ? answers.shift()!.promise
      : method === "users.github.status"
        ? connectedStatus
        : statusFor(params),
  );
  const view = open(["operator.read"], "profile-a", request);
  const row = () => view.get('[id="profile.github.allowConversationalPublishing"]');
  const control = () => row().querySelector("cds-toggle")!;
  await view.until(() => expect(control().disabled).toBe(false));
  expect(control().toggled).toBe(false);

  row().click();
  TestBed.tick();
  expect(request).toHaveBeenLastCalledWith("users.github.publishingPreference", {
    allowConversationalPublishing: true,
  });
  expect([control().toggled, control().disabled]).toEqual([true, true]);
  saves[0]!.reject(new Error("Synthetic refusal"));
  await view.until(() => expect(control().disabled).toBe(false));
  expect(control().toggled).toBe(false);
  expect(view.get("[role=alert]").textContent).toContain("Synthetic refusal");

  row().click();
  TestBed.tick();
  saves[1]!.resolve({ ...connectedStatus.personal, allowConversationalPublishing: true });
  await view.until(() => expect(control().disabled).toBe(false));
  expect(control().toggled).toBe(true);
});

it("has the address that links and the settings search look for", () => {
  const view = open(["operator.read"], "profile-a", statusRequest());
  expect(view.query("#settings-profile-github-connections")).not.toBeNull();
});
