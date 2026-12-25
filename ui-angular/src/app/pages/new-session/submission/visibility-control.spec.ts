import { runInInjectionContext, signal } from "@angular/core";
import {
  createDraftFixture,
  resetSubmissionMocks,
} from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { afterEach, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createVisibilityControl, NEW_SESSION_DOCKED_LAYOUT_QUERY } from "./visibility-control";

afterEach(resetSubmissionMocks);

function setup(options: { docked?: boolean; draft?: boolean; scopes?: string[] } = {}) {
  vi.stubGlobal("matchMedia", (media: string) =>
    createMediaQueryList(
      media,
      options.docked === true && media === NEW_SESSION_DOCKED_LAYOUT_QUERY,
    ),
  );
  const revision = signal(0);
  const { flow } = createDraftFixture({
    scopes: options.scopes ?? ["operator.admin"],
    onChange: () => revision.update((count) => count + 1),
  });
  const draftAvailable = signal(options.draft ?? false);
  const control = runInInjectionContext(createPageInjector(), () =>
    createVisibilityControl({
      submission: () => {
        revision();
        return flow;
      },
      draftAvailable,
    }),
  );
  const toggle = (mode: "draft" | "incognito") =>
    control.toggles().find((candidate) => candidate.mode === mode);
  return { control, draftAvailable, flow, revision, toggle };
}

it("switches incognito on and off", async () => {
  const { control, flow, toggle } = setup();
  expect(control.toggles().map(({ mode }) => mode)).toEqual(["incognito"]);
  expect(toggle("incognito")).toMatchObject({ active: false, disabled: false });
  toggle("incognito")!.toggle();
  expect(flow.visibility).toBe("incognito");
  expect(control.visibility()).toBe("incognito");
  expect(toggle("incognito")).toMatchObject({ active: true });
  expect(control.noteOpen()).toBe(false);
  toggle("incognito")!.toggle();
  expect(flow.visibility).toBe("normal");
  // Shown once the private draft is gone.
  await vi.waitFor(() => expect(control.visibility()).toBe("normal"));
  expect(toggle("incognito")).toMatchObject({ active: false });
});

it("explains incognito where the notice has no room, also when it is switched quickly", () => {
  const { control, toggle } = setup({ docked: true });
  toggle("incognito")!.toggle();
  expect(control.noteOpen()).toBe(true);
  control.setNoteOpen(false);
  expect(control.noteOpen()).toBe(false);
  toggle("incognito")!.toggle();
  toggle("incognito")!.toggle();
  expect(control.noteOpen()).toBe(true);
  toggle("incognito")!.toggle();
  expect(control.noteOpen()).toBe(false);
});

it("says why incognito cannot be used", () => {
  const { control, toggle } = setup({ scopes: ["operator.read", "operator.write"] });
  expect(toggle("incognito")).toMatchObject({
    disabled: true,
    description: "You need admin access to start an Incognito session.",
  });
  toggle("incognito")!.toggle();
  expect(control.visibility()).toBe("normal");
});

it("offers a draft where the Gateway has it, and keeps the way out of a chosen one", () => {
  const { control, draftAvailable, toggle } = setup({ draft: true });
  expect(control.toggles().map(({ mode }) => mode)).toEqual(["draft", "incognito"]);
  const draft = toggle("draft")!;
  expect(draft.ariaLabel).toBe(`${draft.label}: ${draft.description}`);
  draft.toggle();
  draftAvailable.set(false);
  expect(toggle("draft")).toMatchObject({ active: true });
  toggle("draft")!.toggle();
  expect(toggle("draft")).toBeUndefined();
});

it("cannot be changed while the session is created", () => {
  const { flow, revision, toggle } = setup({ draft: true });
  vi.spyOn(flow, "submitting", "get").mockReturnValue(true);
  revision.update((count) => count + 1);
  expect([toggle("draft")?.disabled, toggle("incognito")?.disabled]).toEqual([true, true]);
  toggle("draft")!.toggle();
  expect(flow.visibility).toBe("normal");
});
