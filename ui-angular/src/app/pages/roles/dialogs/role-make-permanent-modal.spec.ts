import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { RoleDefinition } from "@ui/pages/roles/role-catalog.ts";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import {
  createRolesContext,
  person,
  rolesConfig,
  type RolesContextOptions,
  WRITER,
} from "../testing/roles-context";
import { screen, text } from "../testing/roles-page";
import { lazyRoleMakePermanentDialog } from "./lazy-make-permanent";
import { RoleMakePermanentModal } from "./role-make-permanent-modal";

const GUEST: RoleDefinition = {
  sessions: { others: "invited", maxInvitedAccess: "send" },
  agents: "*",
  scopes: ["operator.sessions.write"],
};

async function openModal(options: RolesContextOptions = {}, prepare = createRolesContext) {
  i18n.setLocale("en");
  const dom = installDialogDom();
  const app = prepare({ config: rolesConfig({ writer: GUEST }), ...options });
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: app.context },
      { provide: APPLICATION_GATEWAY, useValue: app.context.gateway },
    ],
  });
  const clear = vi.fn(async (_tools: readonly string[]) => true);
  const close = vi.fn();
  const fixture = TestBed.createComponent(RoleMakePermanentModal);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  for (const [name, value] of Object.entries({
    person: "carol",
    tools: ["browser"],
    clear,
    closeDialog: close,
  })) {
    fixture.componentRef.setInput(name, value);
  }
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
    dom.restore();
  });
  const settled = async () => {
    for (let round = 0; round < 3; round += 1) {
      await fixture.whenStable();
      await dom.completeFrames();
    }
  };
  await settled();
  return {
    ...app,
    ...screen(root),
    root,
    clear,
    close,
    settled,
    text: () => text(root),
    submit: () => root.querySelector<HTMLButtonElement>("button[type=submit]")!,
    definitions: () =>
      (app.config() as { gateway: { roles: { definitions: Record<string, RoleDefinition> } } })
        .gateway.roles.definitions,
    waitFor: (assertion: () => void) =>
      vi.waitFor(async () => {
        await settled();
        assertion();
      }),
  };
}

describe("dialog that makes tool grants permanent", () => {
  it("offers a retry when people can't be read instead of loading forever", async () => {
    let failing = true;
    const modal = await openModal({ people: [person("carol", "writer")] }, (options) => {
      const app = createRolesContext(options);
      app.answers.set("users.list", () => {
        if (failing) throw new Error("users.list failed");
        return { profiles: [person("carol", "writer")] };
      });
      return app;
    });
    await modal.waitFor(() => expect(modal.text()).toContain("users.list failed"));
    expect(modal.text()).not.toContain("Loading people");
    expect(modal.submit().disabled).toBe(true);
    failing = false;
    modal.press("Retry");
    await modal.waitFor(() => expect(modal.text()).not.toContain("users.list failed"));
    expect(modal.submit().disabled).toBe(false);
    expect(modal.log).toEqual([]);
  });

  it("adds the tools to a role that only this person has, then clears the session", async () => {
    const modal = await openModal({ people: [person("carol", "writer")] });
    await modal.waitFor(() => expect(text(modal.submit())).toBe("Add browser to Carol’s role"));
    expect(modal.root.querySelector("cds-text-input")).toBeNull();
    modal.clear.mockResolvedValueOnce(false);
    modal.submit().click();
    await modal.waitFor(() => expect(text(modal.submit())).toBe("Retry removing allowances"));
    expect(modal.text()).toContain("Role updated; session allowances couldn’t be removed.");
    expect(modal.close).not.toHaveBeenCalled();
    modal.submit().click();
    await modal.waitFor(() => expect(modal.close).toHaveBeenCalledOnce());
    expect(modal.log).toEqual(["config.patch Add session tools to role writer"]);
    expect(modal.clear.mock.calls).toEqual([[["browser"]], [["browser"]]]);
    expect(modal.definitions()["writer"]?.sessions.invitedAlsoAllow).toEqual(["browser"]);
  });

  it("copies a role that others have too, assigns the copy, and keeps the original", async () => {
    const modal = await openModal({
      people: [person("carol", "writer"), person("dan", "writer")],
    });
    await modal.waitFor(() => expect(text(modal.submit())).toBe("Create a role for Carol"));
    expect(modal.root.querySelector<HTMLElement & { value: string }>("cds-text-input")?.value).toBe(
      "writer-carol",
    );
    expect(modal.text()).toContain("writer → writer-carol");
    expect(modal.box("Carol").disabled).toBe(true);
    expect(modal.log).toEqual([]);
    modal.submit().click();
    await modal.waitFor(() => expect(modal.close).toHaveBeenCalledOnce());
    expect(modal.log).toEqual([
      "config.patch Create role writer-carol",
      'users.setRole {"profileId":"carol","role":"writer-carol"}',
    ]);
    expect(modal.clear).toHaveBeenCalledExactlyOnceWith(["browser"]);
    expect(modal.definitions()["writer-carol"]?.sessions.invitedAlsoAllow).toEqual(["browser"]);
    expect(modal.definitions()["writer"]).toEqual(GUEST);
  });

  it("does not clear the session while the role is not saved", async () => {
    const modal = await openModal({ people: [person("carol", "writer")] });
    await modal.waitFor(() => expect(modal.submit().disabled).toBe(false));
    modal.patching.answer = async () => false;
    modal.submit().click();
    await modal.waitFor(() => expect(modal.text()).toContain("Couldn’t save the role."));
    expect(modal.clear).not.toHaveBeenCalled();
    expect(modal.close).not.toHaveBeenCalled();
  });

  it.each([
    [{ scopes: ["operator.read"] }, "Only administrators can manage roles."],
    [{ people: [person("dan", "writer")] }, "This person isn’t in the people list anymore"],
    [{ people: [person("carol")] }, "Carol has no role to copy."],
    [
      { people: [person("carol", "gone")], config: rolesConfig({ writer: WRITER }) },
      "no role to copy",
    ],
  ] satisfies [RolesContextOptions, string][])(
    "says why it is blocked: %j",
    async (options, reason) => {
      const modal = await openModal(options);
      await modal.waitFor(() => expect(modal.text()).toContain(reason));
      expect(modal.submit().disabled).toBe(true);
      modal.root.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
      await modal.settled();
      expect(modal.log).toEqual([]);
    },
  );

  it("loads on demand for the pages that show it", async () => {
    const lazy = lazyRoleMakePermanentDialog();
    expect(lazy.component()).toBeUndefined();
    lazy.load();
    await vi.waitFor(() => expect(lazy.component()).toBe(RoleMakePermanentModal));
  });
});
