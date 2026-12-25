import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { openChatView, SESSION_KEY } from "./testing/chat-view-fixture";

it("gives a plugin what the conversation and the composer show", async () => {
  const onSend = vi.fn();
  const onDraftChange = vi.fn();
  const messages = [{ role: "user", content: "Hello" }];
  const { view, show, host } = await openChatView({ messages, onSend, onDraftChange });
  expect(view.surfaces.transcript()).toMatchObject({
    sessionKey: SESSION_KEY,
    agentId: "main",
    messages,
    stream: null,
  });
  host.chatStream = "Streamed";
  TestBed.tick();
  expect(view.surfaces.transcript().stream).toBe("Streamed");
  view.surfaces.composer().setDraft("Next");
  expect(onDraftChange).toHaveBeenCalledWith("Next");
  await view.surfaces.composer().send();
  expect(onSend).toHaveBeenCalledOnce();

  show({ canSend: true, submitDisabledReason: "Still loading", disabledReason: "Offline" });
  expect(view.surfaces.composer()).toMatchObject({
    canSend: false,
    disabledReason: "Still loading",
  });
  show({ canSend: true, submitDisabledReason: null, disabledReason: null });
  expect(view.surfaces.composer()).toMatchObject({ canSend: true, disabledReason: null });
});

it("sets the width of messages and where the notices of the session stand", async () => {
  const { view, show } = await openChatView({ chatMessageMaxWidth: "60ch", detailsEnabled: true });
  expect(view.widths()).toEqual({
    "--chat-thread-max-width": "60ch",
    "--chat-message-max-width": "100%",
  });
  expect(view.noticesInGutter()).toBe(true);
  show({ chatMessageMaxWidth: undefined, detailsEnabled: false });
  expect(view.widths()).toEqual({});
  expect(view.noticesInGutter()).toBe(false);
});
