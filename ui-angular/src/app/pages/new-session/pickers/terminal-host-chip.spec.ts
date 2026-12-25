import { resetSubmissionMocks } from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { createNewSessionRouteData } from "@ui/pages/new-session/location.test-support.ts";
import { afterEach, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { createPlaceOptions } from "../places/testing/place-options";
import { NewSessionTerminalHostChip } from "./terminal-host-chip";
import { get, option, render, textOf } from "./testing/picker-fixture";

prepareJsdomForPopovers();
afterEach(resetSubmissionMocks);

const host = (hostId: string, label: string) => ({ hostId, label });

function mount(terminalHosts: ReturnType<typeof host>[]) {
  const { params, place, set } = createPlaceOptions();
  set({ data: { ...createNewSessionRouteData(), terminalHosts } });
  const view = render(NewSessionTerminalHostChip, { params });
  return { ...view, place };
}

it("gives a recovery path when no devices are listed for the native CLI", () => {
  const { root } = mount([]);
  expect(root.querySelector('[role="status"]')?.textContent.trim()).toBe(
    "No devices are listed for this CLI. Install it on the Gateway host or connect a device with CLI access, then reconnect to the Gateway.",
  );
  expect(root.querySelector("button")).toBeNull();
});

it("asks for a computer when several run the program", async () => {
  const { place } = mount([host("gateway:local", "Gateway"), host("node:studio", "Studio")]);
  const select = vi.spyOn(place, "selectTerminalHost").mockImplementation(() => undefined);
  const trigger = get<HTMLButtonElement>("#new-session-where-trigger");
  expect(trigger.getAttribute("aria-label")).toContain(
    textOf(".new-session-page__trigger-label") ?? "missing",
  );
  trigger.click();
  await vi.waitFor(() => expect(option("node:studio")).not.toBeNull());
  option("node:studio")?.click();
  expect(select).toHaveBeenCalledExactlyOnceWith("node:studio");
  await vi.waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
});
