import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { chatSessionActionAccess, type ChatSessionActionInput } from "./chat-session-access";

const methods = [
  "sessions.compact",
  "chat.abort",
  "sessions.abort",
  "sessions.rewind",
  "sessions.fork",
  "sessions.reset",
  "sessions.branches.switch",
];

function gatewaySnapshot(scopes: string[], advertised = methods, phase = "connected") {
  // The access check reads only these fields.
  return {
    client: {},
    phase,
    hello: { auth: { role: "operator", scopes }, features: { methods: advertised } },
  } as unknown as ApplicationGatewaySnapshot;
}

function setup(scopes: string[], initial: ChatSessionActionInput) {
  const snapshot = signal(gatewaySnapshot(scopes));
  const input = signal(initial);
  TestBed.configureTestingModule({
    providers: [{ provide: GatewayService, useValue: { snapshot } }],
  });
  const access = TestBed.runInInjectionContext(() => chatSessionActionAccess(input));
  const allowed = () =>
    Object.entries(access())
      .filter(([, value]) => value.allowed)
      .map(([action]) => action);
  return { snapshot, input, access, allowed };
}

it("follows scopes and the connection", () => {
  const { snapshot, access, allowed } = setup(["operator.write"], { hasLocalRun: true });
  expect(allowed()).toEqual(["abort", "fork"]);
  snapshot.set(gatewaySnapshot(["operator.admin"]));
  expect(allowed()).toHaveLength(6);
  snapshot.set(gatewaySnapshot(["operator.admin"], methods, "reconnecting"));
  expect(access().abort).toMatchObject({ allowed: false, cause: "disconnected" });
});

it("lets an invited participant abort only the exact chat run", () => {
  const session = { sharingRole: "member", invitedAccess: "send" } as const;
  const { input, allowed } = setup(["operator.sessions.read"], {
    hasLocalRun: true,
    session,
    runId: "own-run",
  });
  expect(allowed()).toEqual(["abort"]);
  input.set({ hasLocalRun: true, session });
  expect(allowed()).toEqual([]);
  input.set({ hasLocalRun: false, session, runId: "own-run" });
  expect(allowed()).toEqual([]);
});

it("requires the abort method that matches the run", () => {
  const { snapshot, input, access } = setup(["operator.write"], { hasLocalRun: true });
  snapshot.set(gatewaySnapshot(["operator.write"], ["chat.abort"]));
  expect(access().abort.allowed).toBe(true);
  input.set({ hasLocalRun: false });
  expect(access().abort).toMatchObject({ allowed: false, cause: "method-unavailable" });
});
