import { expect, it, vi } from "vitest";
import {
  DETAILS_DESKTOP,
  DETAILS_ENVIRONMENT,
  DETAILS_OBSERVERS,
} from "../../chat/details/shell/chat-details-loader";
import { loadChatDetailsDesktopComposition } from "./chat-details-loader";

it("has the code of the desktop details ready when it settles", async () => {
  const parts = [DETAILS_DESKTOP, DETAILS_OBSERVERS, DETAILS_ENVIRONMENT];
  expect(parts.map((part) => part.component())).toEqual([undefined, undefined, undefined]);
  await loadChatDetailsDesktopComposition();
  await vi.waitFor(() => expect(parts.every((part) => part.component())).toBe(true));
  expect(parts.map((part) => part.failure())).toEqual([undefined, undefined, undefined]);
}, 30_000);
