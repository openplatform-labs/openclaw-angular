import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { editorActions } from "./file-actions";
import { mountDetail, textFile } from "./testing/detail-page";

/** The capability is made once for the document, so the app must be there before the first use. */
const setGateway = (kind: "local" | "remote" | null) => {
  if (!kind) {
    Reflect.deleteProperty(window, "__OPENCLAW_NATIVE_GATEWAYS__");
    Reflect.deleteProperty(window, "webkit");
    return;
  }
  const gateway = { isPrimary: true, canPromote: false, health: "ok" };
  const snapshot = {
    gateways: [
      { id: "local", name: "Local Gateway", kind: "local", ...gateway },
      { id: "remote", name: "Remote Gateway", kind: "remote", ...gateway, isPrimary: false },
    ],
    currentId: kind,
  };
  Object.assign(window, {
    __OPENCLAW_NATIVE_GATEWAYS__: snapshot,
    webkit: { messageHandlers: { openclawGateways: { postMessage: vi.fn() } } },
  });
  window.dispatchEvent(new CustomEvent("openclaw:native-gateways-changed", { detail: snapshot }));
};
beforeEach(() => setGateway("local"));
afterEach(() => setGateway(null));

it("offers local editors only while the Gateway runs on this computer", () => {
  const page = mountDetail(
    textFile("const answer = 42;", {
      path: "src/example.ts",
      name: "example.ts",
      root: "/workspace",
    }),
    { fileNavigation: { line: 7 } },
  );
  expect(page.panel.editorPath()).toBe("/workspace/src/example.ts");
  expect(editorActions(page.panel)).toHaveLength(4);
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  page.panel.presentation.setEditorMenuOpen(true);
  page.panel.openInEditor("vscode");
  expect(open).toHaveBeenCalledWith("vscode://file/workspace/src/example.ts:7");
  expect(page.panel.presentation.editorMenuOpen()).toBe(false);

  setGateway("remote");
  TestBed.tick();
  expect(page.panel.editorPath()).toBeNull();
  expect(editorActions(page.panel)).toEqual([]);
  page.panel.openInEditor("vscode");
  expect(open).toHaveBeenCalledOnce();
});
