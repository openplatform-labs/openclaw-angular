import { rolesConfig, WRITER } from "../testing/roles-context";
import { openRolesPage, text, tick } from "../testing/roles-page";
import type { RoleDefinition } from "@ui/pages/roles/role-catalog.ts";

type AgentRow = { id: string; name?: string; identity?: { name: string } };

async function openEditor(agents: AgentRow[], selected: RoleDefinition["agents"]) {
  const page = await openRolesPage({
    search: "?role=writer",
    agents,
    config: rolesConfig({ writer: { ...WRITER, agents: selected } }),
  });
  return {
    ...page,
    checks: () => page.all<HTMLElementTagNameMap["cds-checkbox"]>(".roles-checks cds-checkbox"),
    summary: () => text(page.root.querySelector(".roles-summary li")),
    save: async () => {
      page.press("Save");
      await page.waitFor(() => expect(page.root.querySelector(".roles-savebar")).toBeNull());
      const saved = page.config() as {
        gateway: { roles: { definitions: Record<string, RoleDefinition> } };
      };
      return saved.gateway.roles.definitions["writer"]!;
    },
  };
}

describe("role editor", () => {
  it("uses the first roster label and explicit role order without rescanning either list", async () => {
    const rows = [
      { id: "a", name: "Alias", identity: { name: "Alpha" } },
      { id: "b", name: "Beta" },
      { id: "a", name: "Duplicate" },
      { id: "c" },
    ];
    const selected = ["b", "missing", "a"];
    const find = vi.spyOn(rows, "find");
    const includes = vi.spyOn(selected, "includes");
    const editor = await openEditor(rows, selected);
    const checks = editor.checks().slice(1);
    expect(checks.map((box) => box.labelText)).toEqual(["Alpha", "Beta", "Alpha", "c"]);
    expect(checks.map((box) => box.checked)).toEqual([true, true, true, false]);
    expect(editor.summary()).toBe("Start sessions with Beta, missing, Alpha");
    expect(find).not.toHaveBeenCalled();
    expect(includes).not.toHaveBeenCalled();
  });

  it("snapshots wildcard IDs at edit time but follows roster changes for labels and choices", async () => {
    const editor = await openEditor([{ id: "b" }, { id: "a" }], "*");
    expect(
      editor
        .checks()
        .slice(1)
        .every((box) => box.checked && box.disabled),
    ).toBe(true);
    tick(editor.checks()[0]!);
    await editor.settled();
    expect(editor.summary()).toBe("Start sessions with b, a");
    editor.setAgents([
      { id: "a", name: "Renamed" },
      { id: "c", name: "New" },
    ]);
    await editor.settled();
    expect(editor.summary()).toBe("Start sessions with b, Renamed");
    expect(editor.checks().map((box) => box.checked)).toEqual([false, true, false]);
    tick(editor.checks()[2]!);
    await editor.settled();
    expect(editor.summary()).toBe("Start sessions with b, Renamed, New");
    expect(editor.root.querySelector(".roles-savebar")).not.toBeNull();
    tick(editor.checks()[0]!);
    await editor.settled();
    expect(editor.root.querySelector(".roles-savebar")).toBeNull();
    expect(editor.summary()).toBe("Start sessions with any agent");
  });

  it("explains a role that may use no agent", async () => {
    const editor = await openEditor([{ id: "main", name: "Main" }], ["main"]);
    tick(editor.checks()[1]!, false);
    await editor.settled();
    expect(text(editor.root.querySelector(".roles-checks [role=alert]"))).toContain(
      "Select at least one agent.",
    );
    expect(editor.summary()).toBe("Start sessions with no agents");
    expect(editor.button("Save")?.disabled).toBe(true);
  });

  it("opens invitations at the lowest level and warns about the tools that reach further", async () => {
    const editor = await openRolesPage({
      search: "?role=guest",
      config: rolesConfig({
        guest: {
          ...WRITER,
          sessions: { others: "invited", maxInvitedAccess: "send", invitedAlsoAllow: ["browser"] },
        },
      }),
    });
    const tools = () =>
      editor.all<HTMLElementTagNameMap["cds-checkbox"]>(".roles-tool cds-checkbox");
    const exec = () => tools().find((box) => text(box).startsWith("Run commands"))!;
    expect(editor.text()).not.toContain("rolesTools.");
    expect(text(exec())).toContain("Not an operating-system sandbox.");
    expect(exec().disabled).toBe(true);
    const added = () => tools().find((box) => text(box).startsWith("browser"));
    expect(text(added())).toMatch(/^browser ?Added$/u);
    tick(added()!, false);
    await editor.settled();
    expect(added()?.checked).toBe(false);

    const group = editor.root
      .querySelector('cds-radio-button[value="custom"]')!
      .closest("cds-radio-button-group")!;
    group.value = "custom";
    group.dispatchEvent(new CustomEvent("cds-radio-button-group-changed", { bubbles: true }));
    await editor.settled();
    expect(exec().disabled).toBe(false);
    tick(exec(), false);
    await editor.settled();
    expect(text(exec())).not.toContain("Not an operating-system sandbox.");
    editor.press("Save");
    await editor.waitFor(() => expect(editor.log).toEqual(["config.patch Edit role guest"]));
    const { definitions } = (
      editor.config() as {
        gateway: { roles: { definitions: Record<string, RoleDefinition> } };
      }
    ).gateway.roles;
    expect(definitions["guest"]?.sessions.invitedAlsoAllow).toBeUndefined();
    expect(definitions["guest"]?.sessions.invitedTools).not.toContain("exec");
    expect(definitions["guest"]?.sessions.invitedTools).toContain("read");
  });
});
