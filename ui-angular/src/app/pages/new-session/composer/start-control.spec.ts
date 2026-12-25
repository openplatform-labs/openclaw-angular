import { NewSessionAttachmentDraft } from "@ui/pages/new-session/attachment-draft.ts";
import { afterEach, expect, it, vi } from "vitest";
import { resolveStartControl } from "./start-control";

const control = (options: Partial<Parameters<typeof resolveStartControl>[0]> = {}) =>
  resolveStartControl({
    submitting: false,
    requiresModifier: false,
    canSubmit: true,
    attachmentDraft: new NewSessionAttachmentDraft(
      () => undefined,
      () => undefined,
    ),
    ...options,
  });

afterEach(() => vi.restoreAllMocks());

it("shows the shortcut for the way the user sends", () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows");
  expect(control()).toMatchObject({
    label: "Start session",
    icon: "arrowUp",
    busy: false,
    disabled: false,
    tooltip: "",
    shortcuts: [{ label: "Send", combo: { key: "Enter" } }],
  });
  const background = control({ onBackgroundSubmit: () => undefined });
  expect(background.shortcuts.map(({ label }) => label)).toEqual(["Send", "Background"]);
  expect(background.shortcuts[1]?.combo).toMatchObject({ modifiers: ["mod"], key: "Enter" });
  const modified = control({ requiresModifier: true, onBackgroundSubmit: () => undefined });
  expect(modified.shortcuts[0]?.combo).toMatchObject({ modifiers: ["mod"], key: "Enter" });
  expect(modified.shortcuts[1]?.combo).toMatchObject({
    modifiers: ["mod", "shift"],
    key: "Enter",
  });
});

it.each([
  [{ canSubmit: false, submitDisabledReason: "Pick a device" }, "Pick a device"],
  [{ submitting: true }, "Starting"],
  [{ nativeTerminal: true }, "Start in terminal"],
])("explains itself instead of naming shortcuts for %j", (options, tooltip) => {
  const start = control({ ...options, onBackgroundSubmit: () => undefined });
  expect(start.shortcuts).toEqual([]);
  expect(start.tooltip).toBe(tooltip);
  expect(control({ ...options, hideStartTooltip: true }).tooltip).toBe("");
});

it("looks busy while the session starts or a file is read", () => {
  expect(control({ submitting: true })).toMatchObject({ busy: true, icon: "loader" });
  const attachmentDraft = new NewSessionAttachmentDraft(
    () => undefined,
    () => undefined,
  );
  attachmentDraft.reads.updatePending(attachmentDraft.reads.readSignal, 1);
  expect(control({ attachmentDraft })).toMatchObject({ busy: true, icon: "loader" });
  attachmentDraft.reads.updatePending(attachmentDraft.reads.readSignal, -1);
  expect(control({ attachmentDraft })).toMatchObject({ busy: false, icon: "arrowUp" });
});

it("names no shortcut on a phone", () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Android");
  expect(control()).toMatchObject({ shortcuts: [], tooltip: "Start session" });
});
