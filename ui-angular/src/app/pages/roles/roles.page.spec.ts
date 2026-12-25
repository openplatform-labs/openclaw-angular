import { ADMIN, person, rolesConfig, WRITER } from "./testing/roles-context";
import { choose, fill, openRolesPage, text, tick } from "./testing/roles-page";

const twoRoles = rolesConfig({ writer: WRITER, admin: ADMIN }, { default: "writer" });

describe("roles page", () => {
  it("lists roles with their facts, people and marks, and waits for the config first", async () => {
    const page = await openRolesPage({
      config: twoRoles,
      people: [person("ada", "admin"), person("bob", "writer"), person("eve", "writer")],
    });
    expect(page.status()).toBe("ready");
    expect(page.runtimeConfig.ensureLoaded).toHaveBeenCalledOnce();
    await page.waitFor(() => expect(page.text()).toContain("2 people"));
    const rows = page.all(".settings-row--nav").map(text);
    expect(rows[0]).toMatch(/^writer Default ?Never/u);
    expect(rows[1]).toContain("admin Admin");
    expect(rows[1]).toContain("1 person");
    expect(page.root.querySelector("#gateway\\.roles\\.default")).not.toBeNull();
    page.all<HTMLButtonElement>(".settings-row--nav")[0]?.click();
    expect(page.navigate).toHaveBeenLastCalledWith("roles", { search: "?role=writer" });
    await page.settled();
    expect(text(page.root.querySelector("h1"))).toBe("writer");
    page.press("Roles");
    expect(page.navigate).toHaveBeenLastCalledWith("roles", { search: "" });
  });

  it("tells people without administrator access why there is nothing to manage", async () => {
    const page = await openRolesPage({ scopes: ["operator.read"] });
    expect(page.text()).toContain("Only administrators can manage roles.");
    expect(page.button("New role")).toBeUndefined();
  });

  it("offers a retry when the config or the people cannot be read", async () => {
    const page = await openRolesPage({
      config: null,
      answers: { "users.list": () => Promise.reject(new Error("users.list failed")) },
    });
    page.runtimeConfig.state.lastError = "config.get failed";
    page.publishConfig();
    await page.settled();
    expect(text(page.root.querySelector("[role=alert]"))).toContain("config.get failed");
    page.press("Retry");
    expect(page.runtimeConfig.refresh).toHaveBeenCalledOnce();

    page.setConfig(twoRoles);
    await page.waitFor(() => expect(page.text()).toContain("users.list failed"));
    page.answers.delete("users.list");
    page.press("Retry");
    await page.waitFor(() => expect(page.text()).not.toContain("users.list failed"));
  });

  it("says that the role of an old link is gone and shows the others", async () => {
    const page = await openRolesPage({ search: "?role=retired" });
    expect(page.text()).toContain("OpenClaw couldn’t find this role.");
    expect(page.all(".settings-row--nav")).toHaveLength(1);
  });

  it("changes the default role at once, and takes the choice back when that fails", async () => {
    const page = await openRolesPage({ config: twoRoles });
    const select = () => page.root.querySelector<HTMLElement & { value: string }>("cds-select")!;
    const held = Promise.withResolvers<boolean>();
    page.patching.answer = () => held.promise;
    choose(select(), "admin");
    await page.settled();
    expect(select().value).toBe("admin");
    expect(page.button("New role")?.disabled).toBe(true);
    held.resolve(false);
    await page.waitFor(() => expect(select().value).toBe("writer"));
    expect(text(page.root.querySelector("[role=alert]"))).toContain("Couldn’t save the role.");
    expect(page.button("New role")?.disabled).toBe(false);

    page.patching.answer = async () => true;
    choose(select(), "admin");
    await page.waitFor(() => expect(page.text()).toContain("Role saved."));
    expect(page.config()).toMatchObject({ gateway: { roles: { default: "admin" } } });
  });

  it("saves the reviewed changes of a role and says who reconnects", async () => {
    const page = await openRolesPage({
      search: "?role=writer",
      config: twoRoles,
      people: [person("bob", "writer")],
    });
    expect(page.root.querySelector(".roles-savebar")).toBeNull();
    tick(page.box("Read sessions they can access"));
    await page.settled();
    const bar = () => page.root.querySelector(".roles-savebar");
    await page.waitFor(() =>
      expect(text(bar())).toContain("Saving reconnects 1 person with this role."),
    );
    expect(page.log).toEqual([]);
    page.press("Save");
    await page.waitFor(() => expect(bar()).toBeNull());
    expect(page.log).toEqual(["config.patch Edit role writer"]);
    expect(page.config()).toMatchObject({
      gateway: {
        roles: {
          definitions: {
            writer: { scopes: ["operator.sessions.write", "operator.sessions.read"] },
          },
        },
      },
    });
  });

  it("blocks a save without agents or permissions and names the problem", async () => {
    const page = await openRolesPage({ search: "?role=writer" });
    tick(page.box("Work in sessions they can access"), false);
    await page.settled();
    expect(text(page.root.querySelector(".roles-savebar"))).toContain("Fix this before saving");
    expect(text(page.root.querySelector(".roles-error"))).toContain(
      "Select at least one Gateway permission.",
    );
    expect(page.button("Save")?.disabled).toBe(true);
    page.press("Discard");
    await page.settled();
    expect(page.root.querySelector(".roles-savebar")).toBeNull();
    expect(page.box("Work in sessions they can access").checked).toBe(true);
  });

  it("keeps a draft while someone else changes the role, and saves nothing over it", async () => {
    const page = await openRolesPage({ search: "?role=writer" });
    tick(page.box("Read sessions they can access"));
    await page.settled();
    page.setConfig(rolesConfig({ writer: { ...WRITER, sandbox: "required" } }));
    await page.settled();
    expect(page.text()).toContain("Someone changed this role after you opened it.");
    page.press("Save");
    await page.settled();
    expect(page.log).toEqual([]);
    page.press("Reload");
    await page.settled();
    expect(page.text()).not.toContain("Someone changed this role after you opened it.");
    expect(page.root.querySelector(".roles-savebar")).toBeNull();
  });

  it("marks unsaved roles in the list and drops the drafts with the connection", async () => {
    const page = await openRolesPage({ search: "?role=writer" });
    tick(page.box("Read sessions they can access"));
    await page.settled();
    page.press("Roles");
    await page.settled();
    expect(text(page.root.querySelector(".settings-row--nav"))).toContain("Unsaved changes");
    page.reconnect();
    await page.settled();
    expect(text(page.root.querySelector(".settings-row--nav"))).not.toContain("Unsaved changes");
  });

  it("creates a role from a preset, refuses a taken name, and opens it", async () => {
    const page = await openRolesPage();
    page.press("New role");
    await page.settled();
    const field = page.root.querySelector("cds-text-input")!;
    expect(page.button("Create role")?.disabled).toBe(true);
    for (const [name, problem] of [
      ["writer", "A role with that name already exists."],
      ["Not ok", "Start with a lowercase letter"],
    ] as const) {
      fill(field, name);
      await page.settled();
      expect(text(page.root.querySelector("app-role-name-field [role=alert]"))).toContain(problem);
      expect(page.button("Create role")?.disabled).toBe(true);
    }
    fill(field, "helper");
    const operator = page.root.querySelector<HTMLInputElement>('input[value="operator"]')!;
    operator.checked = true;
    operator.dispatchEvent(new Event("change", { bubbles: true }));
    await page.settled();
    page.press("Create role");
    await page.waitFor(() => expect(page.dialog()).toBeNull());
    expect(page.log).toEqual(["config.patch Create role helper"]);
    expect(page.navigate).toHaveBeenLastCalledWith("roles", { search: "?role=helper" });
    expect(page.config()).toMatchObject({
      gateway: { roles: { definitions: { helper: { sessions: { others: "write" } } } } },
    });
  });

  it("retries only the assignment after a copy was created", async () => {
    const page = await openRolesPage({
      search: "?role=writer",
      people: [person("bob", "writer"), person("eve", "writer")],
    });
    await page.waitFor(() => expect(page.text()).toContain("Bob"));
    page.press("Duplicate");
    await page.settled();
    tick(page.box("Eve"));
    await page.settled();
    page.answers.set("users.setRole", () => Promise.reject(new Error("offline")));
    const submit = page.dialog()!.querySelector<HTMLButtonElement>("button[type=submit]")!;
    submit.click();
    await page.waitFor(() => expect(text(submit)).toBe("Retry assignment"));
    expect(text(page.dialog())).toContain("writer-copy was created, but not everyone");
    expect(text(page.dialog())).toContain("Couldn’t confirm the role assignment for Eve. offline");
    page.answers.delete("users.setRole");
    submit.click();
    await page.waitFor(() => expect(page.dialog()).toBeNull());
    expect(page.log).toEqual([
      "config.patch Create role writer-copy",
      'users.setRole {"profileId":"eve","role":"writer-copy"}',
      'users.setRole {"profileId":"eve","role":"writer-copy"}',
    ]);
  });

  it("assigns the people that were picked, also while the search hides them", async () => {
    const page = await openRolesPage({
      search: "?role=admin",
      config: twoRoles,
      people: [person("ada", "admin"), person("bob", "writer"), person("eve", "writer")],
    });
    await page.waitFor(() => expect(page.text()).toContain("Ada"));
    page.press("Assign people");
    await page.settled();
    expect(page.box("Ada").disabled).toBe(true);
    expect(text(page.box("Ada"))).toContain("Already admin");
    expect(text(page.box("Bob"))).toContain("writer → admin");
    tick(page.box("Bob"));
    await page.settled();
    const search = page.root.querySelector<HTMLElement & { value: string }>("cds-search")!;
    search.dispatchEvent(
      new CustomEvent("cds-search-input", { bubbles: true, detail: { value: "eve" } }),
    );
    await page.settled();
    expect(page.all(".roles-picker__name").map(text)).toEqual(["Eve"]);
    page.press("Assign 1");
    await page.waitFor(() => expect(page.dialog()).toBeNull());
    expect(page.log).toEqual(['users.setRole {"profileId":"bob","role":"admin"}']);
  });

  it("refuses to delete the default role and a role that keeps the own access", async () => {
    const page = await openRolesPage({
      search: "?role=writer",
      config: twoRoles,
      self: "ada",
      people: [person("ada", "admin")],
    });
    expect(page.button("Delete")?.disabled).toBe(true);
    expect(page.text()).toContain("This is the role for people without one.");
    page.location.set({ pathname: "/roles", search: "?role=admin", hash: "" });
    await page.settled();
    page.press("Delete");
    await page.settled();
    expect(text(page.dialog())).toContain("You have this role. Move people to a role with");
    expect(page.dialog()!.querySelector<HTMLButtonElement>("button[type=submit]")?.disabled).toBe(
      true,
    );
    expect(page.log).toEqual([]);
  });

  it("moves the others, then the own profile, and deletes the role after the reconnect", async () => {
    const page = await openRolesPage({
      search: "?role=admin",
      config: rolesConfig(
        { admin: ADMIN, root: ADMIN },
        { default: "root", assignments: { byGithubLogin: { octo: "admin" } } },
      ),
      self: "ada",
      people: [person("ada", "admin"), person("bob", "admin")],
    });
    await page.waitFor(() => expect(page.text()).toContain("Bob"));
    page.press("Delete");
    await page.settled();
    expect(text(page.dialog())).toContain("1 GitHub mappings point at this role.");
    page.answers.set("users.setRole", (params) => {
      const { profileId } = params as { profileId: string };
      return profileId === "ada" ? new Promise(() => {}) : {};
    });
    page.press("Move people and delete");
    await page.waitFor(() => expect(page.log).toHaveLength(2));
    expect(page.log).toEqual([
      'users.setRole {"profileId":"bob","role":"root"}',
      'users.setRole {"profileId":"ada","role":"root"}',
    ]);
    page.reconnect();
    await page.waitFor(() => expect(page.log).toHaveLength(3));
    expect(page.log[2]).toBe("config.patch Delete role admin");
    await page.waitFor(() => expect(page.dialog()).toBeNull());
    expect(page.config()).toEqual({
      gateway: {
        roles: {
          definitions: { root: ADMIN },
          default: "root",
          assignments: { byGithubLogin: { octo: "root" } },
        },
      },
    });
    expect(page.navigate).toHaveBeenLastCalledWith("roles", { search: "" });
  });

  it("forgets a pending deletion when the next connection may not manage roles", async () => {
    const page = await openRolesPage({
      search: "?role=admin",
      config: rolesConfig({ admin: ADMIN, root: ADMIN }),
      self: "ada",
      people: [person("ada", "admin")],
    });
    await page.waitFor(() => expect(page.text()).toContain("Ada"));
    page.press("Delete");
    await page.settled();
    page.answers.set("users.setRole", () => new Promise(() => {}));
    page.press("Move people and delete");
    await page.waitFor(() => expect(page.log).toHaveLength(1));
    page.connection.publish({ phase: "reconnecting" });
    page.connection.publish({
      phase: "connected",
      hello: { ...page.connection.gateway.snapshot.hello!, auth: { role: "operator", scopes: [] } },
    });
    await page.settled();
    expect(page.log).toHaveLength(1);
  });

  it("creates an administrator role and keeps who is signed in before roles apply", async () => {
    const page = await openRolesPage({
      self: "ada",
      people: [person("ada"), person("bob"), person("eve")],
    });
    await page.waitFor(() => expect(page.request).toHaveBeenCalledWith("users.list", {}));
    const select = page.root.querySelector<HTMLElement & { value: string }>("cds-select")!;
    choose(select, "writer");
    await page.settled();
    expect(page.log).toEqual([]);
    expect(text(page.dialog())).toContain("a admin role with full access will be created");
    expect(page.box("Ada").disabled).toBe(true);
    expect(page.box("Ada").checked).toBe(true);
    tick(page.box("Eve"));
    await page.settled();
    page.press("Turn on roles");
    await page.waitFor(() => expect(page.dialog()).toBeNull());
    expect(page.log).toEqual([
      "config.patch Create role admin",
      'users.setRole {"profileId":"eve","role":"admin"}',
      'users.setRole {"profileId":"ada","role":"admin"}',
      "config.patch Set default role writer",
    ]);
    expect(select.value).toBe("writer");
  });

  it("closes no dialog while it saves", async () => {
    const page = await openRolesPage();
    page.press("New role");
    await page.settled();
    fill(page.root.querySelector("cds-text-input")!, "helper");
    await page.settled();
    const held = Promise.withResolvers<boolean>();
    page.patching.answer = () => held.promise;
    page.press("Create role");
    await page.settled();
    const cancel = new CustomEvent("modal-cancel", { bubbles: true, cancelable: true });
    page.dialog()!.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(page.button("Cancel")?.disabled).toBe(true);
    held.resolve(false);
    await page.waitFor(() => expect(page.button("Cancel")?.disabled).toBe(false));
    expect(text(page.dialog())).toContain("Couldn’t save the role.");
    page.press("Cancel");
    await page.settled();
    expect(page.dialog()).toBeNull();
    expect(page.text()).not.toContain("Couldn’t save the role.");
  });
});
