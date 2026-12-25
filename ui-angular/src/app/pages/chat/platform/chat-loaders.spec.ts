import { expect, it, vi } from "vitest";
import { loadFailedReply, readFailedReply } from "./chat-failed-reply-loader";
import { inlineCommandPresentation } from "./chat-inline-command-presentation";
import {
  PendingSessionCreate,
  registerPendingSessionCreateView,
} from "./pending-session-create-lazy";

it("offers run recovery only after a failed reply loaded it", async () => {
  expect(readFailedReply()).toBeUndefined();
  await loadFailedReply();
  expect(readFailedReply()?.bindChatPaneRunRecovery).toBeTypeOf("function");
});

it("keeps an explicit disclosure choice over the default", async () => {
  const { readInlineToolExpansion } = await inlineCommandPresentation();
  expect(readInlineToolExpansion(new Map(), "tool")).toBeUndefined();
  expect(readInlineToolExpansion(new Map([["tool", true]]), "tool")).toBe(true);
});

it("preloads the registered pending-session view and reports its failure", async () => {
  await PendingSessionCreate.preload();
  const load = vi.fn(() => Promise.resolve());
  registerPendingSessionCreateView(load);
  await PendingSessionCreate.preload();
  expect(load).toHaveBeenCalledOnce();
  registerPendingSessionCreateView(() => Promise.reject(new Error("offline")));
  await expect(PendingSessionCreate.preload()).rejects.toThrow("offline");
});
