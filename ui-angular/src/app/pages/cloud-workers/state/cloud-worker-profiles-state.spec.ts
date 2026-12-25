import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { describe, expect, it } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import {
  cloudConfig,
  createCloudServer,
  machineProfile,
  mountProfiles,
  mountReady,
  mountToasts,
  PAGE_METHODS,
  settle,
  startRefusal,
  waitFor,
  type Catalog,
} from "./testing/cloud-workers-fixture";

const operatingSystems = [
  { id: "linux", label: "Linux", default: true },
  { id: "macos", label: "macOS" },
  { id: "windows/wsl2", label: "Windows (WSL2)" },
  { id: "future-os", label: "Future OS", disabledReason: "Upgrade the worker provider." },
];

const otherClient = () => createTestGatewayClient(createCloudServer().request);

describe("profile list", () => {
  it("is empty only once the configuration was read", async () => {
    const { state } = await mountProfiles(createCloudServer());
    expect(state.configLoaded()).toBe(false);
    expect(state.configLoading()).toBe(true);
    await waitFor(() => expect(state.configLoaded()).toBe(true));
    expect(state.profiles()).toEqual([]);
    expect(state.configError()).toBeNull();
  });

  it("offers a retry when the configuration cannot be read", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    server.read = () => {
      throw new Error("Synthetic configuration unavailable");
    };
    const { state } = await mountProfiles(server);
    await waitFor(() =>
      expect(state.configError()).toContain("Synthetic configuration unavailable"),
    );
    expect(state.configLoaded()).toBe(false);
    expect(state.canManage()).toBe(false);
    server.read = undefined;
    state.retryConfig();
    await waitFor(() => expect(state.profiles()).toHaveLength(1));
    expect(state.configError()).toBeNull();
  });

  it("describes crabbox profiles by their settings and others by their provider", async () => {
    const server = createCloudServer(
      cloudConfig({
        custom: { provider: "acme" },
        linux: machineProfile("large", { ttl: "8h", idleTimeout: "45m", target: "linux" }),
        mac: machineProfile("m4", { target: "macos", desktop: true }),
      }),
    );
    server.catalog = () => [{ id: "mac", providerId: "crabbox", operatingSystems }];
    const { state, profile } = await mountReady(server);
    expect(state.profileDescription(profile("custom"))).toBe("Provider: acme");
    expect(state.profileDescription(profile("linux"))).toBe(
      "Crabbox backend: aws · Class: large · Max lifetime: 8h · Idle stop: 45m · Desktop: Disabled",
    );
    await waitFor(() => expect(state.profileStatus("mac")).toBe("advertised"));
    expect(state.profileDescription(profile("mac"))).toBe(
      "Crabbox backend: aws · Class: m4 · Operating system: macOS · Max lifetime: Unknown · Idle stop: Unknown · Desktop: Enabled",
    );
  });
});

describe("access", () => {
  it.each([
    {
      hello: gatewayHello(["config.get", "environments.list"]),
      note: "This connection doesn’t support changing cloud device settings.",
    },
    {
      hello: gatewayHello(PAGE_METHODS, ["operator.read"]),
      note: "You need admin access to manage cloud device profiles.",
    },
  ])("explains why nothing can be changed: $note", async ({ hello, note }) => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const { state, profile, confirm, edit } = await mountProfiles(server, { hello });
    await waitFor(() => expect(state.profiles()).toHaveLength(1));
    expect(state.managementNote()).toBe(note);
    expect(state.canManage()).toBe(false);
    expect(state.addProfile()).toBe(false);
    expect(edit("worker")).toBe(false);
    await state.deleteProfile(profile("worker"));
    await state.saveProfile();
    expect(state.editor()).toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    expect(server.patches).toEqual([]);
  });

  it("asks to reconnect while offline and keeps the list", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const { state, source } = await mountReady(server);
    expect(state.managementNote()).toBeNull();
    source.publish({ phase: "reconnecting" });
    expect(state.managementNote()).toBe("Reconnect to manage cloud device profiles.");
    expect(state.canManage()).toBe(false);
    expect(state.profiles()).toHaveLength(1);
    source.publish({ phase: "connected" });
    await waitFor(() => expect(state.canManage()).toBe(true));
    expect(state.managementNote()).toBeNull();
  });

  it("drops the draft and a pending catalog when admin access is lost", async () => {
    const pending = Promise.withResolvers<Catalog>();
    const server = createCloudServer(cloudConfig({ linux: machineProfile() }));
    server.catalog = () => pending.promise;
    const { state, source, edit } = await mountReady(server);
    expect(edit("linux")).toBe(true);
    state.patchDraft({ setup: "Unsaved private setup", setupEnv: "UNSAVED" });
    source.publish({ hello: gatewayHello(PAGE_METHODS, ["operator.read"]) });
    expect(state.editor()).toBeNull();
    expect(state.draft()).toMatchObject({ setup: "", setupEnv: "" });
    pending.resolve([{ id: "linux", providerId: "crabbox" }]);
    await settle();
    expect(state.profileStatus("linux")).toBe("unavailable");
  });

  it("drops the draft and messages for another account", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    server.patch = () => {
      throw new Error("Synthetic profile save unavailable");
    };
    const { state, source, edit } = await mountReady(server);
    edit("worker");
    state.patchDraft({ ttl: "9h" });
    await state.saveProfile();
    expect(state.saveError()).toContain("Synthetic profile save unavailable");
    source.publish({ client: otherClient() });
    expect(state.editor()).toBeNull();
    expect(state.draft().ttl).toBe("8h");
    expect(state.saveError()).toBeNull();
  });
});

describe("save", () => {
  it("adds a validated profile", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const { state } = await mountReady(server);
    expect(state.addProfile()).toBe(true);
    expect(state.editor()).toEqual({ kind: "add" });
    expect(state.showOperatingSystem()).toBe(false);

    state.patchDraft({ id: "worker", backend: "hetzner", machineClass: "cx22" });
    await state.saveProfile();
    expect(state.saveError()).toBe("This profile ID is already in use. Enter a different ID.");
    state.patchDraft({ id: "fresh" });
    expect(state.saveError()).toBeNull();
    state.patchDraft({ ttl: "soon" });
    await state.saveProfile();
    expect(state.saveError()).not.toBeNull();
    expect(server.patches).toEqual([]);

    state.patchDraft({ ttl: "8h" });
    await state.saveProfile();
    expect(server.patches).toHaveLength(1);
    expect(server.patches[0]).toMatchObject({
      baseHash: "initial",
      note: "cloud workers: add fresh",
    });
    expect(state.editor()).toBeNull();
    expect(state.saving()).toBe(false);
    expect(state.saveError()).toBeNull();
    expect(state.saveNotice()).toBe("Profile saved");
    expect(state.profiles().map(({ id }) => id)).toEqual(["fresh", "worker"]);
    await waitFor(() => expect(state.canManage()).toBe(true));
    expect(state.addProfile()).toBe(true);
    expect(state.saveNotice()).toBeNull();
    expect(state.draft().id).toBe("");
  });

  it.each([
    ["delete", undefined, undefined, operatingSystems],
    ["setup-clear", undefined, undefined, operatingSystems.slice(0, 1)],
    ["setup-clear", "linux", "linux", operatingSystems.slice(0, 1)],
    ["setup-clear", undefined, "macos", operatingSystems],
    ["setup-clear", "linux", "windows/wsl2", operatingSystems],
    ["setup-clear", "windows/wsl2", "", operatingSystems.slice(0, 1)],
    ["setup-clear", "retired-os", "", []],
  ])(
    "forwards %s array intent and saves OS %s as %s without losing unrelated data",
    async (action, initialTarget, target, systems) => {
      const settings = {
        provider: "aws",
        class: "standard",
        ttl: "8h",
        idleTimeout: "45m",
        ...(initialTarget ? { target: initialTarget } : {}),
      };
      const retained = { provider: "crabbox", settings: { ...settings, opaque: null } };
      const projectProfiles = {
        "github.com/acme/pending": "pending",
        "github.com/acme/retained": "retained",
      };
      const server = createCloudServer(
        cloudConfig(
          {
            pending: {
              provider: "crabbox",
              settings: { ...settings, setup: "true", setupEnv: ["QA_WORKER_FLAG"], opaque: null },
            },
            retained,
          },
          { projectProfiles },
        ),
      );
      server.catalog = () => [
        { id: "pending", providerId: "crabbox", operatingSystems: systems },
        ...(server.patches.length ? [{ id: "retained", providerId: "crabbox" }] : []),
      ];
      const { state, profile, edit, runtimeConfig, source } = await mountReady(server);
      expect(state.profiles()).toHaveLength(2);
      if (action === "delete") {
        await state.deleteProfile(profile("pending"));
        expect(state.saveNotice()).toBe("Saved. Changes apply without restarting the Gateway.");
      } else {
        await waitFor(() => expect(state.profileStatus("pending")).toBe("advertised"));
        expect(edit("pending")).toBe(true);
        const listed = systems.some((system) => system.id === initialTarget);
        const offered = systems.length >= 2 || Boolean(initialTarget && !listed);
        expect(state.showOperatingSystem()).toBe(offered);
        expect(state.draft().target).toBe(initialTarget ?? "");
        if (offered) {
          expect(state.operatingSystemDisabled()).toBe(false);
          expect(state.operatingSystemOptions().map((option) => option.value)).toEqual([
            "",
            ...systems.map((system) => system.id),
            ...(initialTarget && !listed ? [initialTarget] : []),
          ]);
          state.selectOperatingSystem(target ?? "");
        }
        state.patchDraft({ setup: "" });
        await state.saveProfile();
        expect(state.saveError()).toBe(
          "Enter a setup command or clear the setup environment names.",
        );
        expect(server.patches).toEqual([]);
        expect(state.draft().setupEnv).toBe("QA_WORKER_FLAG");
        state.patchDraft({ setupEnv: "" });
        await state.saveProfile();
        expect(state.saveNotice()).toBe("Profile saved");
      }
      expect(server.patches).toHaveLength(1);
      await runtimeConfig.refresh();
      await waitFor(() => expect(state.profileStatus("retained")).toBe("advertised"));

      expect(server.patches[0]).toMatchObject({
        baseHash: "initial",
        replacePaths: ["cloudWorkers.profiles.pending.settings.setupEnv"],
      });
      const raw = JSON.parse(server.patches[0]?.raw ?? "");
      expect(Object.keys(raw.cloudWorkers.profiles)).toEqual(["pending"]);
      const { target: _initial, ...settingsWithoutTarget } = settings;
      const saved = {
        provider: "crabbox",
        install: "bundle",
        settings: { ...settingsWithoutTarget, ...(target ? { target } : {}), opaque: null },
      };
      expect(server.config).toEqual({
        cloudWorkers: {
          profiles: action === "delete" ? { retained } : { pending: saved, retained },
          projectProfiles:
            action === "delete" ? { "github.com/acme/retained": "retained" } : projectProfiles,
        },
      });

      if (action === "delete") {
        source.publish({ phase: "reconnecting" });
        expect(state.profileStatus("retained")).toBe("advertised");
        await state.deleteProfile(profile("retained"));
        expect(server.patches).toHaveLength(1);
        return;
      }
      expect(state.editor()).toBeNull();
      const label = systems.find((system) => system.id === target)?.label ?? target;
      const description = state.profileDescription(profile("pending"));
      if (target && target !== "linux") {
        expect(description).toContain(`Operating system: ${label}`);
      } else {
        expect(description).not.toContain("Operating system:");
      }
      await waitFor(() => expect(edit("pending")).toBe(true));
      expect(state.showOperatingSystem()).toBe(systems.length >= 2);
      expect(state.draft().target).toBe(target ?? "");
      state.closeEditor();
      expect(state.addProfile()).toBe(true);
      expect(state.showOperatingSystem()).toBe(false);
    },
  );

  it("sends one save at a time and keeps a rejected draft through a reconnect", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    let pending = Promise.withResolvers<unknown>();
    server.patch = () => pending.promise;
    const { state, source, edit, profile, confirm } = await mountReady(server);
    edit("worker");
    state.patchDraft({ ttl: "9h" });
    const saves = [state.saveProfile(), state.saveProfile()];
    await waitFor(() => expect(server.patches).toHaveLength(1));
    expect(state.saving()).toBe(true);
    expect(state.canManage()).toBe(false);
    state.closeEditor();
    expect(state.editor()).toEqual({ kind: "edit", profileId: "worker" });
    await state.deleteProfile(profile("worker"));
    expect(confirm).not.toHaveBeenCalled();

    pending.reject(new Error("Synthetic profile save unavailable"));
    await Promise.all(saves);
    expect(state.saveError()).toContain("Synthetic profile save unavailable");
    expect(state.draft().ttl).toBe("9h");
    expect(state.saving()).toBe(false);
    expect(server.patches).toHaveLength(1);

    source.publish({ phase: "reconnecting", hello: null });
    source.publish({ phase: "connected", hello: gatewayHello(PAGE_METHODS) });
    await waitFor(() => expect(state.canManage()).toBe(true));
    expect(state.saveError()).toContain("Synthetic profile save unavailable");
    expect(state.draft().ttl).toBe("9h");
    expect(state.editor()).toEqual({ kind: "edit", profileId: "worker" });

    pending = Promise.withResolvers();
    const save = state.saveProfile();
    await waitFor(() => expect(server.patches).toHaveLength(2));
    source.publish({ hello: gatewayHello([], ["operator.read"]) });
    expect(state.managementNote()).toBe("You need admin access to manage cloud device profiles.");
    expect(state.editor()).toBeNull();
    expect(state.saving()).toBe(false);
    await save;
    pending.resolve({ ok: true, config: server.config, hash: "after" });
    await settle();
    expect(state.saveNotice()).toBeNull();
    expect(state.saveError()).toBeNull();
  });

  it.each([undefined, "the page closed", "admin access was lost", "the connection ended"])(
    "writes a settings draft first and patches only while allowed (%s)",
    async (change) => {
      const methods = [...PAGE_METHODS, "config.set"];
      const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
      const page = await mountReady(server, { hello: gatewayHello(methods) });
      const { state, source, edit, destroy, runtimeConfig } = page;
      const draft = Promise.withResolvers<void>();
      const config = { ...server.config, note: "typed elsewhere" };
      server.draftWrite = async () => {
        await draft.promise;
        Object.assign(server, { config, hash: "draft" });
        return { config, hash: "draft" };
      };
      runtimeConfig.patchForm(["note"], "typed elsewhere");
      edit("worker");
      const save = state.saveProfile();
      await waitFor(() =>
        expect(server.request.mock.calls.map(([method]) => method)).toContain("config.set"),
      );
      expect(state.saving()).toBe(true);
      expect(server.patches).toEqual([]);
      if (change === "the page closed") {
        destroy();
      } else if (change === "admin access was lost") {
        source.publish({ hello: gatewayHello(methods, ["operator.read"]) });
      } else if (change === "the connection ended") {
        source.publish({ phase: "reconnecting" });
      }
      draft.resolve();
      await save;
      await settle();
      if (change) {
        expect(server.patches).toEqual([]);
        expect(state.saveNotice()).toBeNull();
        expect(state.saveError()).toBeNull();
      } else {
        expect(server.patches.map(({ baseHash }) => baseHash)).toEqual(["draft"]);
        expect(state.saveNotice()).toBe("Profile saved");
      }
    },
  );

  it("waits for a configuration that is being read again", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const { state, edit, runtimeConfig } = await mountReady(server);
    edit("worker");
    const reading = Promise.withResolvers<void>();
    server.read = () => reading.promise;
    const refresh = runtimeConfig.refresh();
    await waitFor(() => expect(state.configLoading()).toBe(true));
    expect(state.canManage()).toBe(false);
    await state.saveProfile();
    expect(server.patches).toEqual([]);
    expect(state.editor()).toEqual({ kind: "edit", profileId: "worker" });
    server.read = undefined;
    reading.reject(new Error("Synthetic read failure"));
    await refresh;
  });

  it("does not report a save that its connection did not survive", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const pending = Promise.withResolvers<unknown>();
    server.patch = () => pending.promise;
    const { state, source, edit } = await mountReady(server);
    edit("worker");
    const save = state.saveProfile();
    await waitFor(() => expect(server.patches).toHaveLength(1));
    source.publish({ phase: "reconnecting" });
    expect(state.saving()).toBe(false);
    await save;
    pending.reject(new Error("Connection closed"));
    await settle();
    expect(state.saveError()).toBeNull();
    expect(state.editor()).toEqual({ kind: "edit", profileId: "worker" });
  });
});

describe("refused save", () => {
  it("withdraws its message with the editor, but not the one of a refused delete", async () => {
    const toasts = mountToasts();
    const shown = () =>
      toasts.toasts.filter((entry) => entry.active).map((entry) => String(entry.options.message));
    const server = createCloudServer(
      cloudConfig({ worker: machineProfile(), other: machineProfile() }),
    );
    server.patch = () => {
      throw startRefusal();
    };
    const { state, edit, profile } = await mountReady(server);
    edit("worker");
    state.patchDraft({ ttl: "9h" });
    await state.deleteProfile(profile("other"));
    await waitFor(() => expect(state.canManage()).toBe(true));
    await state.saveProfile();
    expect(server.patches).toHaveLength(2);
    expect(shown()).toEqual([
      expect.stringContaining("Saving the cloud device profile didn’t start"),
      expect.stringContaining("Deleting other didn’t start"),
    ]);
    expect(state.saveError()).toBeNull();
    expect(state.draft().ttl).toBe("9h");
    await waitFor(() => expect(edit("other")).toBe(true));
    expect(shown()).toEqual([expect.stringContaining("Deleting other didn’t start")]);
  });

  it.each(["leaves", "closes"])("stays silent when the user %s the page first", async (exit) => {
    const toasts = mountToasts();
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const pending = Promise.withResolvers<unknown>();
    server.patch = () => pending.promise;
    const { state, edit, router, destroy } = await mountReady(server);
    edit("worker");
    const save = state.saveProfile();
    await waitFor(() => expect(server.patches).toHaveLength(1));
    if (exit === "leaves") {
      await router.navigateByUrl("/settings/advanced");
      await settle();
    } else {
      destroy();
    }
    pending.reject(startRefusal());
    await save;
    await settle();
    expect(toasts.toasts).toEqual([]);
  });
});

describe("delete", () => {
  it("asks first and closes the editor of the deleted profile", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const { state, edit, profile, confirm } = await mountReady(server);
    edit("worker");
    confirm.mockResolvedValueOnce(false);
    await state.deleteProfile(profile("worker"));
    expect(server.patches).toEqual([]);
    await state.deleteProfile(profile("worker"));
    expect(confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        danger: true,
        title: "Delete this cloud device profile?",
        message: expect.stringContaining("Deleting worker also removes repository defaults"),
      }),
    );
    expect(server.patches).toHaveLength(1);
    expect(state.editor()).toBeNull();
    expect(state.profiles()).toEqual([]);
  });

  it.each(["client", "gateway address", "access", "connection"])(
    "does not delete when the %s changed during the question",
    async (change) => {
      const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
      const page = await mountReady(server);
      const { state, source, confirm, connection } = page;
      confirm.mockImplementationOnce(async () => {
        if (change === "client") {
          source.publish({ client: createTestGatewayClient(server.request) });
          await waitFor(() => expect(state.canManage()).toBe(true));
        } else if (change === "gateway address") {
          connection.gatewayUrl = "ws://other.example.test";
        } else if (change === "access") {
          source.publish({ hello: gatewayHello(PAGE_METHODS, ["operator.read"]) });
        } else {
          source.publish({ phase: "reconnecting" });
        }
        return true;
      });
      await state.deleteProfile(page.profile("worker"));
      expect(server.patches).toEqual([]);
      expect(state.saveError()).toContain("delete");
    },
  );

  it("reports a profile that is already gone from the saved configuration", async () => {
    const server = createCloudServer(cloudConfig({ worker: machineProfile() }));
    const { state, profile, runtimeConfig } = await mountReady(server);
    const worker = profile("worker");
    server.config = cloudConfig({});
    server.hash = "elsewhere";
    await runtimeConfig.refresh();
    await waitFor(() => expect(state.profiles()).toEqual([]));
    await state.deleteProfile(worker);
    expect(server.patches).toEqual([]);
    expect(state.saveError()).not.toBeNull();
    expect(state.saving()).toBe(false);
  });
});
