import { expect, it } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import {
  cloudConfig,
  createCloudServer,
  machineProfile,
  mountProfiles,
  mountReady,
  PAGE_METHODS,
  PAGE_PATH,
  settle,
  waitFor,
} from "./testing/cloud-workers-fixture";

const FIELD = "cloudWorkersPage.profile.operatingSystem";

function workerServer() {
  return createCloudServer(cloudConfig({ worker: machineProfile(), other: machineProfile() }));
}

it("opens the editor for a linked field once the configuration is loaded", async () => {
  const { state, router } = await mountProfiles(workerServer(), { url: `${PAGE_PATH}#${FIELD}` });
  expect(state.editor()).toBeNull();
  expect(state.linkedField()).toBeNull();
  await waitFor(() => expect(state.linkedField()).toBe(FIELD));
  expect(state.editor()).toEqual({ kind: "add" });
  // The linked field is shown although there is nothing to choose.
  expect(state.showOperatingSystem()).toBe(true);
  expect(state.operatingSystemDisabled()).toBe(true);

  state.patchDraft({ id: "typed" });
  state.closeEditor();
  await waitFor(() => expect(state.linkedField()).toBeNull());
  expect(router.url).toBe(PAGE_PATH);
  expect(state.editor()).toBeNull();

  await router.navigateByUrl(`${PAGE_PATH}#${FIELD}`);
  await waitFor(() => expect(state.editor()).toEqual({ kind: "add" }));
  expect(state.draft().id).toBe("");
});

it("points at a field of the open editor without replacing its draft", async () => {
  const { state, router, edit } = await mountReady(workerServer());
  edit("worker");
  state.patchDraft({ ttl: "9h" });
  await router.navigateByUrl(`${PAGE_PATH}#cloudWorkersPage.profile.ttl`);
  await waitFor(() => expect(state.linkedField()).toBe("cloudWorkersPage.profile.ttl"));
  expect(state.editor()).toEqual({ kind: "edit", profileId: "worker" });
  expect(state.draft().ttl).toBe("9h");
});

it("clears the link after a save", async () => {
  const { state, router, server } = await mountReady(workerServer(), {
    url: `${PAGE_PATH}?from=search#${FIELD}`,
  });
  await waitFor(() => expect(state.editor()).toEqual({ kind: "add" }));
  state.patchDraft({ id: "fresh", backend: "aws", machineClass: "large" });
  await state.saveProfile();
  expect(server.patches).toHaveLength(1);
  await waitFor(() => expect(state.linkedField()).toBeNull());
  expect(router.url).toBe(`${PAGE_PATH}?from=search`);
  await settle();
  expect(state.editor()).toBeNull();
  expect(state.saveNotice()).toBe("Profile saved");
});

it.each(["cloudWorkersPage.profile.unknown", "cloudWorkers.profiles.worker", "%E0%A4%A"])(
  "ignores the address #%s",
  async (hash) => {
    const { state } = await mountReady(workerServer(), { url: `${PAGE_PATH}#${hash}` });
    await settle();
    expect(state.linkedField()).toBeNull();
    expect(state.editor()).toBeNull();
  },
);

it("follows the link only when admin access is granted", async () => {
  const { state, source } = await mountProfiles(workerServer(), {
    url: `${PAGE_PATH}#${FIELD}`,
    hello: gatewayHello(PAGE_METHODS, ["operator.read"]),
  });
  await waitFor(() => expect(state.configLoaded()).toBe(true));
  await settle();
  expect(state.linkedField()).toBeNull();
  expect(state.editor()).toBeNull();
  source.publish({ hello: gatewayHello(PAGE_METHODS) });
  await waitFor(() => expect(state.linkedField()).toBe(FIELD));
  expect(state.editor()).toEqual({ kind: "add" });
});

it("does not reopen an editor that lost admin access", async () => {
  const { state, source } = await mountReady(workerServer(), { url: `${PAGE_PATH}#${FIELD}` });
  await waitFor(() => expect(state.editor()).toEqual({ kind: "add" }));
  source.publish({ hello: gatewayHello(PAGE_METHODS, ["operator.read"]) });
  await settle();
  expect(state.editor()).toBeNull();
  source.publish({ hello: gatewayHello(PAGE_METHODS) });
  await waitFor(() => expect(state.canManage()).toBe(true));
  await settle();
  expect(state.editor()).toBeNull();
});

it.each([
  ["another provider", { provider: "acme", settings: { class: "a" } }],
  ["no class", { provider: "crabbox", settings: { provider: "aws" } }],
])("opens the advanced settings for a profile with %s", async (_, profile) => {
  const server = createCloudServer(cloudConfig({ "odd.one": profile }));
  const { state, router, edit } = await mountReady(server);
  expect(edit("odd.one")).toBe(false);
  await waitFor(() =>
    expect(router.url).toBe(
      "/settings/advanced?section=cloudWorkers#cloudWorkers.profiles.odd.one",
    ),
  );
  expect(state.editor()).toBeNull();
});
