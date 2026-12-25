import { signal } from "@angular/core";
import {
  createDraftFixture,
  resetSubmissionMocks,
} from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { draftWhereChipParams, resolveWhereChip } from "@ui/pages/new-session/where-chip.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { get, option, render } from "./testing/picker-fixture";
import { WhereChip } from "./where-chip";

prepareJsdomForPopovers();
afterEach(() => {
  resetSubmissionMocks();
  sessionStorage.clear();
  localStorage.clear();
});

const suggestedProfile = { id: "cloud", providerId: "crabbox", providerDisplayId: "aws" };
const profile = { ...suggestedProfile, executionModes: ["worker-turn"] };

async function renderSuggestion() {
  const revision = signal(0);
  const publish = () => revision.update((count) => count + 1);
  const adoption = Promise.withResolvers<unknown>();
  let saved = false;
  const draft = createDraftFixture({
    onChange: publish,
    methods: [
      "environments.list",
      "environments.adoptSuggestedProfile",
      "sessions.create",
      "sessions.dispatch",
    ],
    scopes: ["operator.admin", "operator.read", "operator.write"],
    request: async (method) => {
      if (method === "environments.list") {
        return saved
          ? { environments: [], profiles: [profile] }
          : { environments: [], profiles: [], suggestedProfile };
      }
      if (method === "environments.adoptSuggestedProfile") {
        const response = await adoption.promise;
        saved = true;
        return response;
      }
      return {};
    },
  });
  const { context, flow, gateway, place } = draft;
  onTestFinished(() => {
    place.modelControl.invalidate(true);
    place.browser.disconnect();
    gateway.disconnect();
  });
  await gateway.refreshCloudProfiles();
  place.browser.popoverCallbacks("where").onPopoverShow();
  const params = (): NewSessionPlaceControlsOptions => {
    revision();
    return {
      place,
      gateway,
      context,
      data: undefined,
      submitting: flow.submitting,
      pendingPlacement: Boolean(flow.pendingPlacement.sessionKey),
      onConnectMachine: vi.fn(),
      onNavigate: vi.fn(),
      onFocusComposer: vi.fn(),
      onChange: publish,
    };
  };
  render(WhereChip, {
    params,
    state: () => {
      revision();
      return resolveWhereChip(draftWhereChipParams(place, gateway));
    },
  });
  await vi.waitFor(() => expect(option("suggested-cloud")?.disabled).toBe(false));
  const dispatched = () =>
    draft.request.mock.calls.some(([method]) => method === "sessions.dispatch");
  return { ...draft, adoption, dispatched };
}

const trigger = () => get<HTMLButtonElement>("#new-session-where-trigger");

it("presents held adoption, retains its error, and selects only the accepted retry result", async () => {
  const { adoption, dispatched, flow, place, request } = await renderSuggestion();
  option("suggested-cloud")?.click();
  await vi.waitFor(() => expect(trigger().disabled).toBe(true));
  expect(place.cloudProfileId).toBe("");
  expect(dispatched()).toBe(false);
  adoption.reject(new Error("Cloud login expired"));
  await vi.waitFor(() => {
    expect(trigger().disabled).toBe(false);
    expect(flow.error).toBe("Cloud login expired");
  });
  expect(place.cloudProfileId).toBe("");
  const retry = Promise.withResolvers<unknown>();
  request.mockImplementation(async (method) => {
    if (method === "environments.adoptSuggestedProfile") {
      return retry.promise;
    }
    return method === "environments.list" ? { environments: [], profiles: [profile] } : {};
  });
  place.browser.popoverCallbacks("where").onPopoverShow();
  await vi.waitFor(() => expect(option("suggested-cloud")?.disabled).toBe(false));
  option("suggested-cloud")?.click();
  await vi.waitFor(() => expect(trigger().disabled).toBe(true));
  expect(place.cloudProfileId).toBe("");
  retry.resolve({ profile });
  await vi.waitFor(() => {
    expect(place.cloudProfileId).toBe("cloud");
    expect(trigger().disabled).toBe(false);
  });
  expect(dispatched()).toBe(false);
});

it.each([
  ["local reselection", true],
  ["local reselection", false],
  ["Gateway reconnection", true],
  ["Gateway reconnection", false],
] as const)(
  "releases held adoption on %s and ignores its late result (accepted=%s)",
  async (outcome, accepted) => {
    const { adoption, context, dispatched, flow, gateway, place, request } =
      await renderSuggestion();
    flow.setMessage("Prepare this repository");
    option("suggested-cloud")?.click();
    await vi.waitFor(() => expect(trigger().disabled).toBe(true));
    expect(flow.submitBlock()?.gate).toBe("cloud");
    if (outcome === "local reselection") {
      place.selectDevice("");
    } else {
      context.gateway.snapshot.phase = "connecting";
      gateway.synchronize(context.gateway);
      place.invalidateGatewayDiscovery(true);
    }
    await vi.waitFor(() => expect(trigger().disabled).toBe(false));
    expect(place.cloudProfileId).toBe("");
    if (accepted) {
      adoption.resolve({ profile });
    } else {
      adoption.reject(new Error("Retired Cloud login expired"));
    }
    await Promise.allSettled(request.mock.results.map(({ value }) => value));
    await vi.waitFor(() => {
      expect(trigger().disabled).toBe(false);
      expect(gateway).toMatchObject({
        cloudProfiles: outcome === "local reselection" && accepted ? [profile] : [],
        suggestedProfile:
          outcome === "local reselection" && !accepted ? suggestedProfile : undefined,
      });
    });
    expect(place.cloudProfileId).toBe("");
    expect(place.suggestedCloudProfile.pending).toBe(false);
    expect(flow.error).toBeNull();
    expect(dispatched()).toBe(false);
  },
);
