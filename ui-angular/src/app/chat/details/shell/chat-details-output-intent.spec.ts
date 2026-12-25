import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { waitFor } from "../../tools/cards/testing/settle";
import {
  DESKTOP_WORDS,
  mountDetailsSession,
  provideDetailsContext,
  stubAnimations,
} from "./testing/details-fixture";

/** Port of ui/src/pages/chat/components/chat-details-output-intent.test.tsx. */
async function mountOutputs() {
  stubAnimations();
  provideDetailsContext();
  const navigate = vi.fn();
  const artifacts = Array.from({ length: 5 }, (_, id) => ({
    id: String(id),
    title: `Demo ${id}.md`,
    type: "document",
    download: { mode: "bytes" as const },
  }));
  const outputs: NonNullable<ChatDetailsProps["outputs"]> = {
    artifacts,
    artifactsError: null,
    dashboard: null,
    dashboardError: null,
    onOpenArtifact: vi.fn(),
    onViewAll: navigate,
    renderArtifactIcon: () => null,
    renderViewAllIcon: () => null,
  };
  const view = await mountDetailsSession(
    {
      selectedSession: { key: "agent:main:details", sessionId: "session-1", kind: "direct" },
      desktopPresentation: DESKTOP_WORDS,
      desktopDisclosures: { expanded: { outputs: true }, onExpandedChange: vi.fn() },
      outputs,
    },
    { desktop: true },
  );
  const button = () => view.query<HTMLButtonElement>(".chat-outputs__view-all");
  await waitFor(() => expect(button()).not.toBeNull());
  return { view, button, outputs, navigate, artifacts };
}

it("opens Files through the current callback when Outputs refreshes before the visible button settles", async () => {
  const { view, button, outputs, navigate, artifacts } = await mountOutputs();
  const shown = button()!;
  shown.click();
  expect(navigate).toHaveBeenCalledOnce();
  navigate.mockClear();
  const refreshed = vi.fn();
  view.update({ outputs: { ...outputs, onViewAll: refreshed } });
  expect(button()).toBe(shown);
  shown.click();
  expect(refreshed).toHaveBeenCalledOnce();
  expect(navigate).not.toHaveBeenCalled();

  // Angular draws in the same step, so nothing old stays on the screen while a new read is on.
  const pending = Promise.withResolvers<void>();
  onTestFinished(() => pending.resolve());
  view.update({
    outputs: {
      ...outputs,
      artifactRead: {
        items: artifacts,
        resolved: true,
        loaded: false,
        loading: true,
        error: null,
        readResult: pending.promise,
      },
      onViewAll: refreshed,
    },
  });
  expect(shown.isConnected).toBe(false);
  expect(view.screen.get("status")).toBeDefined();
  pending.resolve();
  await waitFor(() => expect(button()).not.toBeNull());
  button()!.click();
  expect(refreshed).toHaveBeenCalledTimes(2);
});

it.each(["session", "agent", "incarnation", "visibility"] as const)(
  "rejects a visible View all callback after its %s changes",
  async (retirement) => {
    const { view, button, outputs, navigate } = await mountOutputs();
    const shown = button()!;
    if (retirement === "visibility") {
      view.set({ presented: false });
    } else {
      view.update({
        outputs: { ...outputs, onViewAll: vi.fn() },
        ...{
          session: { sessionKey: "agent:main:other" },
          agent: { currentAgentId: "other" },
          incarnation: {
            selectedSession: {
              key: "agent:main:details",
              kind: "direct" as const,
              sessionId: "session-2",
            },
          },
        }[retirement],
      });
    }
    shown.click();
    expect(navigate).not.toHaveBeenCalled();
  },
);
