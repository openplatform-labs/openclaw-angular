import {
  clearNativeGatewayTestState,
  setNativeGatewayTestState,
} from "@ui/test-helpers/native-gateways.ts";
import { afterEach, describe, expect, it } from "vitest";
import {
  fileResult,
  flush,
  mountPanel,
  prepareDiffPage,
  result,
  SNAPSHOT_PATCH,
  waitFor,
} from "./testing/diff-page";

// Port of the tests of ui/src/pages/chat/components/session-diff-panel.test.ts that run in the app
// for the Mac. A browser is what all other specs of this folder run in: the UI looks for the app only once.

prepareDiffPage();
afterEach(() => clearNativeGatewayTestState());

describe("the review in the app for the Mac", () => {
  it("keeps the saved files of a stopped cloud session, without what needs a checkout", async () => {
    setNativeGatewayTestState("local");
    const { click, find, get, panel } = mountPanel({
      loader: async () => ({
        ...result("cloud/session"),
        unavailableReason: "workspace_stopped",
        files: [{ path: "saved.txt", status: "modified", additions: 0, deletions: 0 }],
      }),
    });
    await waitFor(() => expect(panel.textContent).toContain("Saved changed files are shown."));
    expect(panel.textContent).toContain("saved.txt");
    expect(panel.textContent).toContain("Start the cloud session to load this diff.");
    expect(panel.textContent).not.toContain("There’s no change preview for this file.");
    expect(panel.textContent).not.toContain("No changes yet in this session’s checkout.");
    expect(find(".session-diff__toolbar-button")).toBeNull();
    click(".session-diff__file-menu");
    await waitFor(() => void get('button[data-value="open-file"]'));
    expect(find('button[data-value="open-editor"]')).toBeNull();
  });

  it.each([
    { name: "a gateway on another computer", gateway: "remote", execNode: null, offered: false },
    { name: "a run on another node", gateway: "local", execNode: "build-mac", offered: false },
    { name: "a checkout on this computer", gateway: "local", execNode: null, offered: true },
  ] as const)("offers editors only for files of this computer: $name", async (testCase) => {
    setNativeGatewayTestState(testCase.gateway);
    const { click, find, get } = mountPanel({
      execNode: testCase.execNode,
      loader: async () => ({ ...fileResult(SNAPSHOT_PATCH), root: "/workspace" }),
    });
    await waitFor(() => void get(".session-diff__file-menu"));
    click(".session-diff__file-menu");
    await waitFor(() => void get('button[data-value="open-file"]'));
    expect(find('button[data-value="open-editor"]') !== null).toBe(testCase.offered);
  });

  it("closes a menu with editors when the app switches to another computer", async () => {
    setNativeGatewayTestState("local");
    const { click, find, get } = mountPanel({
      loader: async () => ({ ...fileResult(SNAPSHOT_PATCH), root: "/workspace" }),
    });
    await waitFor(() => void get(".session-diff__file-menu"));
    click(".session-diff__file-menu");
    await waitFor(() => void get('button[data-value="open-editor"]'));
    setNativeGatewayTestState("remote");
    flush();
    expect(find("openclaw-session-diff-menu")).toBeNull();
  });
});
