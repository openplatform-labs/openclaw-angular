import { signal } from "@angular/core";
import { projectChatSessionToolGrants } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import { createSessionToolGrants, type SessionToolGrantsProps } from "./session-tool-grants";

const grants =
  projectChatSessionToolGrants({
    sessionKey: "agent:main:main",
    members: [],
    role: "owner",
    allowedVisibilities: [],
    identities: [{ type: "human", id: "owner", label: "Mia" }],
    toolGrants: [
      {
        identityId: "guest",
        tool: "write",
        grantedBy: "owner",
        grantedAt: 1,
        actions: ["revoke", "makePermanent"],
      },
      { identityId: "guest", tool: "exec", grantedBy: "unknown", grantedAt: 2, actions: [] },
    ],
  }).get("guest") ?? [];

function mount(overrides: Partial<SessionToolGrantsProps> = {}) {
  const props = signal<SessionToolGrantsProps>({
    person: "guest",
    name: "Noah",
    grants,
    ...overrides,
  });
  return { props, list: createSessionToolGrants(props) };
}

describe("tool grants of a session", () => {
  it("names who granted each tool, and takes back only what may be taken back", () => {
    const onRevoke = vi.fn();
    const { list } = mount({ onRevoke });
    const { rows } = list.view();
    expect(rows.map(({ tool }) => tool)).toEqual(["exec", "write"]);
    expect(rows[1]?.by).toContain("Mia");
    expect(rows[0]?.by).toContain("unknown");
    expect(rows[0]?.revoke).toBeUndefined();
    expect(rows[1]?.revoke).toMatchObject({
      label: expect.stringMatching(/write.*Noah/u),
      disabled: false,
    });
    list.revoke("exec");
    expect(onRevoke).not.toHaveBeenCalled();
    list.revoke("write");
    expect(onRevoke).toHaveBeenCalledExactlyOnceWith("write");
  });

  it("shows the reason when a grant cannot be taken back now", () => {
    const onRevoke = vi.fn();
    const { list } = mount({ onRevoke, disabledReason: "Reconnect first" });
    expect(list.view().rows[1]?.revoke).toMatchObject({
      disabled: true,
      reason: "Reconnect first",
    });
    list.revoke("write");
    expect(onRevoke).not.toHaveBeenCalled();
  });

  it("asks before it makes grants permanent, with the grants of that moment", async () => {
    const onClearGrants = vi.fn(async () => true);
    const { list, props } = mount();
    expect(list.view().makePermanent).toBeUndefined();
    props.update((current) => ({ ...current, onClearGrants }));
    expect(list.view().makePermanent?.label).toContain("Noah");
    list.makePermanent();
    props.update((current) => ({ ...current, grants: [] }));
    const dialog = list.permanent();
    expect(dialog).toMatchObject({ person: "guest", tools: ["write"] });
    await expect(dialog?.clear(["write"])).resolves.toBe(true);
    expect(onClearGrants).toHaveBeenCalledExactlyOnceWith(["write"]);
    list.closePermanent();
    expect(list.permanent()).toBeNull();
  });
});
