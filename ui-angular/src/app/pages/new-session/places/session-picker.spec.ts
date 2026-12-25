import { runInInjectionContext, type EnvironmentInjector } from "@angular/core";
import { resetSubmissionMocks } from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createSessionPicker, type SessionPickerKind } from "./session-picker";
import { createPlaceOptions } from "./testing/place-options";

afterEach(resetSubmissionMocks);

function setup(kind: SessionPickerKind = "where") {
  const options = createPlaceOptions();
  const injector: EnvironmentInjector = createPageInjector();
  const picker = runInInjectionContext(injector, () =>
    createSessionPicker({ kind, params: options.params }),
  );
  return { ...options, injector, picker };
}

const stale = () => new TypeError("Failed to fetch dynamically imported module");

describe("session picker", () => {
  it("opens and closes with the draft", () => {
    const { picker, place } = setup("project");
    expect(picker.open()).toBe(false);
    picker.openChanged(true);
    expect(picker.open()).toBe(true);
    expect(place.browser.popoverOpen("project")).toBe(true);
    picker.openChanged(false);
    expect(picker.open()).toBe(false);
    expect(picker.triggerId).toBe("new-session-project-trigger");
    expect(picker.popoverId).toBe("new-session-project-popover");
  });

  it("has arrow keys only where the contents are a list", () => {
    expect(setup("where").picker.navigation).not.toBeNull();
    expect(setup("checkout").picker.navigation).toBeNull();
  });

  it("cannot be used while the session is created", () => {
    const { picker, set } = setup("project");
    expect(picker.disabled()).toBe(false);
    set({ submitting: true });
    expect(picker.disabled()).toBe(true);
    set({ pendingPlacement: true });
    expect(picker.disabled()).toBe(true);
  });

  it("waits with the environment while a suggested cloud profile is added", () => {
    for (const kind of ["where", "project"] as const) {
      const { picker, place } = setup(kind);
      vi.spyOn(place.suggestedCloudProfile, "pending", "get").mockReturnValue(true);
      expect(picker.disabled()).toBe(kind === "where");
    }
  });

  it("gives the focus back to the trigger unless the user moved on", () => {
    const { picker } = setup();
    const trigger = document.body.appendChild(document.createElement("button"));
    const surface = document.body.appendChild(document.createElement("div"));
    const inside = surface.appendChild(document.createElement("input"));
    const elsewhere = document.body.appendChild(document.createElement("input"));
    onTestFinished(() => [trigger, surface, elsewhere].forEach((element) => element.remove()));
    inside.focus();
    picker.afterHide(surface, trigger);
    expect(document.activeElement).toBe(trigger);
    trigger.blur();
    picker.afterHide(surface, trigger);
    expect(document.activeElement).toBe(trigger);
    elsewhere.focus();
    picker.afterHide(surface, trigger);
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe("contents of a picker that did not load", () => {
  it("retries an ordinary failure without asking for a new page", async () => {
    const probe = vi.fn();
    vi.stubGlobal("fetch", probe);
    const { picker } = setup();
    picker.openChanged(true);
    await picker.retry();
    expect(picker.failure()).toBeNull();
    const error = new Error("Temporary picker failure");
    picker.fail(error);
    expect(picker.failure()).toEqual({ error, stale: false });
    await picker.retry();
    expect(picker.failure()).toBeNull();
    expect(probe).not.toHaveBeenCalled();
  });

  it.each(["closed", "destroyed"] as const)(
    "asks for the new page after an update, and gives up once the picker is %s",
    async (end) => {
      const answer = Promise.withResolvers<Response>();
      const probe = vi.fn(() => answer.promise);
      vi.stubGlobal("fetch", probe);
      const replace = vi.fn();
      vi.stubGlobal("location", { href: "http://localhost/new", pathname: "/new", replace });
      const { picker, injector } = setup();
      picker.openChanged(true);
      picker.fail(stale());
      expect(picker.failure()?.stale).toBe(true);
      const retrying = picker.retry();
      await vi.waitFor(() => expect(probe).toHaveBeenCalledOnce());
      if (end === "closed") {
        picker.openChanged(false);
      } else {
        injector.destroy();
      }
      answer.resolve(new Response("<html></html>"));
      await retrying;
      expect(replace).not.toHaveBeenCalled();
      expect(picker.failure()?.stale).toBe(true);
    },
  );
});
