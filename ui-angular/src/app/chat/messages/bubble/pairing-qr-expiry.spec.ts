import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import * as media from "@ui/pages/chat/components/chat-message-media.ts";
import { afterEach, expect, it, vi } from "vitest";
import { flush } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { GroupedMessage } from "./grouped-message";

// Port of ui/src/pages/chat/components/chat-message-qr-lifecycle.test.tsx.

const KEY = "shared-pairing-expiry";
const IMAGE = "data:image/png;base64,cXJwbmc=";
const resource = () => media.readChatMediaResource("pairing-qr", KEY);
const optionsFor = (mediaOwner?: object) => ({
  isStreaming: false,
  showReasoning: false,
  mediaOwner,
});

afterEach(() => vi.useRealTimers());

function show(preparation: ReturnType<typeof prepareChatMessageRender>, owner?: object) {
  return mountView(GroupedMessage, {
    preparation,
    messageKey: KEY,
    options: optionsFor(owner),
  });
}

it("waits for nothing in a message without a pairing code", () => {
  const view = show(prepareChatMessageRender({ role: "assistant", content: "Ready" }));
  expect(view.host.textContent).toContain("Ready");
  expect(resource()).toBeUndefined();
});

it("replaces the code when it runs out, also after another view of it was closed", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-23T05:00:00Z"));
  const preparation = prepareChatMessageRender({
    role: "assistant",
    content: [{ type: "openclaw_pairing_qr", image_url: IMAGE, expiresAtMs: Date.now() + 1_000 }],
  });
  const firstOwner = {};
  const first = show(preparation, {});
  const second = show(preparation, firstOwner);
  expect(resource()?.subscribers.size).toBe(2);
  expect(second.host.textContent).not.toContain("Pairing code expired");
  expect(second.host.innerHTML).toContain(IMAGE);

  first.unmount();
  expect(resource()?.subscribers.size).toBe(1);
  expect(resource()?.refresh).toBeDefined();

  // Another pane takes the message over. The one before it lets go of everything it had.
  second.set({ options: optionsFor({}) });
  media.releaseChatMediaResourceOwner(firstOwner);
  const current = resource();
  expect(current?.subscribers.size).toBe(1);
  expect(current?.refresh).toBeDefined();

  await vi.advanceTimersByTimeAsync(1_000);
  flush();
  expect(second.host.textContent).toContain("Pairing code expired");
  expect(second.host.innerHTML).not.toContain(IMAGE);
  expect(resource()).toBeUndefined();
  expect(current?.refresh).toBeUndefined();
});

it("stops the clock when the last view closes", () => {
  vi.useFakeTimers();
  const view = show(
    prepareChatMessageRender({
      role: "assistant",
      content: [{ type: "openclaw_pairing_qr", image_url: IMAGE, expiresAtMs: Date.now() + 1_000 }],
    }),
    {},
  );
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  const waiting = resource();
  view.unmount();
  expect(waiting?.refresh).toBeUndefined();
  expect(resource()).toBeUndefined();
});
