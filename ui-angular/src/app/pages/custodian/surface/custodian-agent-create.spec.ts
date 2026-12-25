import type { ApplicationContext } from "@ui/app/context.ts";
import { expect, it, vi, type Mock } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { chatReply, createCustodianContext, mountSurface } from "./testing/custodian-fixture";

/** Port of custodian-page-agent-create.test.ts: the conversation opens to create an agent. */
function setup(request: Mock) {
  const calls: string[] = [];
  const refreshList = vi.fn().mockResolvedValue({ mainKey: "main" });
  const { context: base } = createCustodianContext(request);
  // SAFETY: the fixture has the parts that the conversation uses, and these replace three of them.
  const context = {
    ...base,
    gateway: { ...base.gateway, setSessionKey: (key: string) => calls.push(`session:${key}`) },
    agents: { ...base.agents, refreshList },
    agentSelection: {
      ...base.agentSelection,
      set: (id: string | null) => calls.push(`agent:${id}`),
    },
  } as unknown as ApplicationContext;
  return { calls, context, refreshList };
}

it("explains the missing access before it sends a request to create an agent", async () => {
  const request = vi.fn();
  const { context } = setup(request);
  context.gateway.snapshot.hello = {
    ...context.gateway.snapshot.hello!,
    auth: { role: "operator", scopes: ["operator.read"] },
  };
  const { surface } = mountSurface(context, { newAgentIntent: true });
  await waitForSettled(() => expect(surface.error()).not.toBeNull());
  expect(request).not.toHaveBeenCalled();
  const { message } = surface.error()!;
  for (const text of [
    "doesn’t have admin access",
    "Reconnect with admin access",
    "set up OpenClaw",
  ]) {
    expect(message).toContain(text);
  }
  expect(message).not.toContain("Update the Gateway");
});

it("reads the agents again and opens the first session of the created one", async () => {
  const request = vi.fn().mockResolvedValue({
    ...chatReply("Ready."),
    action: "open-agent",
    agentDraft: "hatch",
    agentId: "researcher",
  });
  const { calls, context, refreshList } = setup(request);
  mountSurface(context, { newAgentIntent: true });
  await waitForSettled(() => expect(context.navigate).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0]?.[1]).toMatchObject({ welcomeVariant: "new-agent" });
  expect(refreshList).toHaveBeenCalledOnce();
  expect(calls).toEqual(["agent:researcher", "session:agent:researcher:main"]);
  expect(context.navigate).toHaveBeenCalledWith("chat", {
    pathname: "/chat/researcher",
    search: "?draft=Wake%20up%2C%20my%20friend!",
  });
});

it("hands the setup of a model account to the profile page", async () => {
  const request = vi
    .fn()
    .mockResolvedValue({ ...chatReply("Ready."), handoff: { kind: "model-accounts" } });
  const { calls, context, refreshList } = setup(request);
  mountSurface(context, { newAgentIntent: true });
  await waitForSettled(() => expect(context.navigate).toHaveBeenCalledWith("profile"));
  flush();
  expect(refreshList).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
  expect(request.mock.calls.map(([method]) => method)).toEqual(["openclaw.chat"]);
});
