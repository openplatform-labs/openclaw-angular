import type { ChatModelControlsProps } from "@ui/pages/chat/components/chat-model-controls.types.ts";
import { ChatPaneModelControl } from "./chat-pane-model-control";

it("passes the streamed text on without reading it", () => {
  const stream = vi.fn(() => "Half a sen");
  const model = Object.defineProperty(
    { sessionKey: "agent:main:main", connected: true },
    "stream",
    { configurable: true, enumerable: true, get: stream },
  );
  // SAFETY: a partial fixture; without a snapshot the substitute reads only the session key.
  const { stale, controls } = ChatPaneModelControl({
    model: model as unknown as ChatModelControlsProps,
  });
  expect(stale).toBe(false);
  expect(controls.connected).toBe(true);
  expect(stream).not.toHaveBeenCalled();
  expect(Reflect.get(controls, "stream")).toBe("Half a sen");
});
