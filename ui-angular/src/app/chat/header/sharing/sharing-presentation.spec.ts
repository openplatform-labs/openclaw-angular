import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import type {
  ChatSessionSharingOutcome,
  ChatSessionSharingProps,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { createChatSessionSharingPresentation } from "./sharing-presentation";
import {
  human,
  publicShare,
  sharingProps,
  sharingSession,
  sharingState,
  withSource,
} from "./testing/sharing-fixture";

const setup = (patch: Partial<ChatSessionSharingProps> = {}) => {
  const { source, made } = withSource(sharingProps(patch), createChatSessionSharingPresentation);
  TestBed.tick();
  return { source, presentation: made };
};
const people = {
  identities: [human("alice", "Alice")],
  permissions: [
    {
      identityId: "alice",
      level: "read" as const,
      options: ["read", "send"] as ("read" | "send")[],
    },
  ],
};

describe("changes of the sharing", () => {
  it.each([
    ["visibility:shared", "is the present one"],
    ["visibility:draft", "is not offered"],
    ["visibility:nonsense", "is unknown"],
    ["nonsense", "is unknown"],
  ])("does nothing for %s, which %s", async (value) => {
    const { source, presentation } = setup({ state: sharingState() });
    await expect(presentation.select(value)).resolves.toBeUndefined();
    expect(source().onVisibilityChange).not.toHaveBeenCalled();
  });

  it.each([
    ["someone else owns the session", { session: sharingSession({ sharingRole: "member" }) }],
    ["no session is known", { session: undefined }],
    ["the state is being read", { state: sharingState({}, true) }],
  ])("refuses every change when %s", async (_name, patch) => {
    const onPublicShareChange = vi.fn();
    const { source, presentation } = setup({
      allowedVisibilities: ["shared", "draft"],
      onPublicShareChange,
      ...patch,
    });
    for (const value of ["visibility:draft", "public:enable", "permission:send:alice"]) {
      await expect(presentation.select(value)).resolves.toEqual({ status: "unavailable" });
    }
    expect(source().onVisibilityChange).not.toHaveBeenCalled();
    expect(source().onMemberChange).not.toHaveBeenCalled();
    expect(onPublicShareChange).not.toHaveBeenCalled();
  });

  it("copies only a link that exists", async () => {
    const onCopyPublicLink = vi.fn(async () => ({ status: "success" as const }));
    const { source, presentation } = setup({ state: sharingState(), onCopyPublicLink });
    await presentation.select("public:copy");
    expect(onCopyPublicLink).not.toHaveBeenCalled();
    source.update((props) => ({ ...props, state: sharingState({ publicShare }) }));
    await expect(presentation.select("public:copy")).resolves.toEqual({ status: "success" });
    expect(onCopyPublicLink).toHaveBeenCalledOnce();
  });

  it("changes a person only to another level that the gateway offers", async () => {
    const { source, presentation } = setup({
      session: sharingSession({ visibility: "read-only" }),
      state: sharingState(people),
    });
    for (const value of ["read:alice", "suggest:alice", "send:nobody", "send:"]) {
      await expect(presentation.select(`permission:${value}`)).resolves.toEqual({
        status: "unavailable",
      });
    }
    expect(source().onMemberChange).not.toHaveBeenCalled();
    await presentation.select("permission:send:alice");
    expect(source().onMemberChange).toHaveBeenCalledExactlyOnceWith("alice", true);
  });

  it("takes back a grant only when it can be taken back", async () => {
    const onToolGrantRevoke = vi.fn();
    const grant = {
      identityId: "alice",
      tool: "write",
      grantedBy: "owner",
      grantedAt: 1,
      actions: ["revoke" as const],
    };
    const { source, presentation } = setup({
      state: sharingState({ ...people, toolGrants: [grant] }),
      onToolGrantRevoke,
    });
    for (const value of ["alice", "alice\0read", "alice\0write\0more", "\0write"]) {
      await expect(presentation.select(`tool-grant:${value}`)).resolves.toEqual({
        status: "unavailable",
      });
    }
    source.update((props) => ({ ...props, toolGrantRevokeDisabledReason: "Read only" }));
    await presentation.select("tool-grant:alice\0write");
    expect(onToolGrantRevoke).not.toHaveBeenCalled();
    source.update((props) => ({ ...props, toolGrantRevokeDisabledReason: undefined }));
    await presentation.select("tool-grant:alice\0write");
    expect(onToolGrantRevoke).toHaveBeenCalledExactlyOnceWith("alice", "write");
  });

  it("shows only the failure of the last change", async () => {
    const answers = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    const onVisibilityChange = vi
      .fn()
      .mockReturnValueOnce(answers[0]!.promise)
      .mockReturnValueOnce(answers[1]!.promise);
    const { presentation } = setup({
      allowedVisibilities: ["shared", "draft"],
      onVisibilityChange,
    });
    const first = presentation.select("visibility:draft");
    const second = presentation.select("visibility:draft");
    expect(presentation.busy()).toBe(true);
    answers[0]!.reject(new Error("First"));
    await expect(first).resolves.toEqual({ status: "failed", error: "First" });
    expect(presentation.failure()).toBeUndefined();
    expect(presentation.busy()).toBe(true);
    answers[1]!.reject(new Error("Second"));
    await second;
    expect(presentation.busy()).toBe(false);
    expect(presentation.error()).toBe("Second");
  });

  it.each(["session", "signal", "destroyed"] as const)(
    "ends a change that belongs to the past: %s",
    async (end) => {
      const answer = Promise.withResolvers<ChatSessionSharingOutcome>();
      const lifetime = new AbortController();
      const { source, presentation } = setup({
        allowedVisibilities: ["shared", "draft"],
        operationSignal: lifetime.signal,
        onVisibilityChange: () => answer.promise,
      });
      const change = presentation.select("visibility:draft");
      expect(presentation.busy()).toBe(true);
      const scope = presentation.scope();
      if (end === "destroyed") {
        TestBed.resetTestingModule();
      } else {
        source.update((props) => ({
          ...props,
          session: sharingSession({ sessionId: end === "session" ? "next" : "original" }),
          operationSignal: end === "signal" ? new AbortController().signal : lifetime.signal,
        }));
        expect(presentation.scope()).not.toBe(scope);
        expect(presentation.busy()).toBe(false);
        lifetime.abort();
      }
      await expect(change).resolves.toBeUndefined();
      answer.reject(new Error("Too late"));
      await answer.promise.catch(() => undefined);
      expect(presentation.failure()).toBeUndefined();
      expect(presentation.busy()).toBe(false);
    },
  );
});
