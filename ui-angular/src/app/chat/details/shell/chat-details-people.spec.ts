import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import { projectChatSessionToolGrants } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import {
  ChatDetailsPeopleSummary,
  type ParticipantMessages,
  ParticipantMessagePreview,
} from "./chat-details-people";
import { ChatDetailsPeople } from "./chat-details-people-list";
import { provideDetailsContext } from "./testing/details-fixture";
import { screen } from "./testing/screen";

/** Port of ui/src/pages/chat/components/chat-details-people.test.tsx. */
const profile = (id: string, label: string): SessionParticipant => ({
  identity: { type: "profile", id },
  label,
});
const crowd = (length: number) =>
  Array.from({ length }, (_, index) => profile(`person-${index}`, `Person ${index}`));

function mountPeople(inputs: Record<string, unknown>) {
  const view = mountView(ChatDetailsPeople, inputs);
  return { ...view, ...screen(view.host) };
}

function mountSummary(inputs: Record<string, unknown>) {
  const view = mountView(ChatDetailsPeopleSummary, inputs);
  return { ...view, ...screen(view.host) };
}

beforeEach(() => void provideDetailsContext());

it("keeps same-name identities distinct, marks only the owner and retains focused activity links on updates", () => {
  const owner = profile("alex", "Alex");
  const remote: SessionParticipant = {
    identity: { type: "remote", pluginId: "chat", domain: "team", idKind: "user", id: "alex" },
    label: "Alex",
  };
  const navigate = vi.fn();
  const summary = mountSummary({ people: [owner, remote, owner], expanded: false });
  const view = mountPeople({
    people: [owner, remote, owner],
    ownerIdentity: owner.identity,
    personActivity: { basePath: "", navigate },
  });
  expect(summary.texts("People: 2.")).toBe(1);
  expect(summary.texts("2 participants")).toBe(0);
  expect(view.all("listitem")).toHaveLength(2);
  expect(view.texts("Owner")).toBe(1);
  const link = view.link("Alex Owner");
  link.focus();
  view.set({ people: [{ ...owner, label: "Alex Rivera" }, remote] });
  expect(document.activeElement).toBe(link);
  expect(view.link("Alex Rivera Owner")).toBe(link);
  link.click();
  expect(navigate).toHaveBeenCalledExactlyOnceWith("alex", "Alex Rivera");
});

it("shows just the overlapping avatars and overflow without a second visible total", () => {
  const people = crowd(8);
  const view = mountSummary({ people, expanded: false });
  const avatars = () => view.host.querySelectorAll(".chat-details-people__preview-avatar").length;
  expect(view.texts("People: 8.")).toBe(1);
  expect(view.texts("8")).toBe(0);
  expect(view.texts("+6")).toBe(1);
  expect(avatars()).toBe(2);
  expect(view.host.querySelector("a, button")).toBeNull();
  view.set({ expanded: true });
  expect(view.texts("8")).toBe(0);
  expect(view.texts("+6")).toBe(0);
  view.set({ people: people.slice(0, 3) });
  expect(view.texts("3")).toBe(0);
  view.set({ expanded: false });
  expect(view.host.querySelector(".chat-details-people__overflow")).toBeNull();
  expect(avatars()).toBe(3);
});

it("omits count metadata for a partial People list", () => {
  const view = mountSummary({ people: crowd(4), expanded: false, partial: true });
  expect(view.texts("People: 4.")).toBe(0);
  view.set({ partial: false });
  expect(view.texts("4")).toBe(0);
  expect(view.texts("People: 4.")).toBe(1);
});

it("lists each participant's session grants with their grantor and a Revoke action", () => {
  const owner = profile("alex", "Alex");
  const grants = projectChatSessionToolGrants({
    sessionKey: "agent:main:shared",
    owner: { type: "human", id: "alex", label: "Alex" },
    members: [{ identityId: "carol", addedAt: 1, access: "send" }],
    identities: [{ type: "human", id: "carol", label: "Carol" }],
    role: "owner",
    allowedVisibilities: ["shared"],
    toolGrants: [
      { identityId: "carol", tool: "write", grantedBy: "alex", grantedAt: 2, actions: ["revoke"] },
      { identityId: "carol", tool: "exec", grantedBy: "alex", grantedAt: 3, actions: [] },
    ],
  });
  const revoke = vi.fn();
  const view = mountPeople({
    people: [owner, profile("carol", "Carol")],
    ownerIdentity: owner.identity,
    toolGrants: grants,
    revokeToolGrantDisabledReason: undefined,
    onRevokeToolGrant: revoke,
  });
  expect(view.texts("Allowed for this session")).toBe(1);
  const rows = [...view.host.querySelectorAll(".chat-session-tool-grants__grant")];
  expect(rows.map((row) => row.textContent?.replaceAll(/\s+/gu, " ").trim())).toEqual([
    expect.stringMatching(/^exec ?allowed by Alex$/u),
    expect.stringMatching(/^write ?allowed by Alex ?Revoke$/u),
  ]);
  view.button("Revoke write for Carol").click();
  expect(revoke).toHaveBeenCalledExactlyOnceWith("carol", "write");
  view.set({ revokeToolGrantDisabledReason: "Reconnect to change access." });
  expect(view.button("Revoke write for Carol").disabled).toBe(true);
});

it("shows no grant section or Revoke action without grants or a revoke owner", () => {
  const people = [profile("carol", "Carol")];
  const grant = {
    tool: "write",
    grantedBy: "Alex",
    grantedAt: 1,
    revocable: true,
    permanent: true,
  };
  const view = mountPeople({ people, toolGrants: new Map([["carol", [grant]]]) });
  expect(view.texts("Allowed for this session")).toBe(1);
  expect(view.query("button")).toBeNull();
  view.set({ toolGrants: new Map() });
  expect(view.texts("Allowed for this session")).toBe(0);
});

it("offers making a participant's grants permanent only for grants that allow it", () => {
  const result = (actions: ("revoke" | "makePermanent")[]) =>
    projectChatSessionToolGrants({
      sessionKey: "agent:main:shared",
      members: [{ identityId: "carol", addedAt: 1, access: "send" }],
      identities: [{ type: "human", id: "carol", label: "Carol" }],
      role: "owner",
      allowedVisibilities: ["shared"],
      toolGrants: [
        { identityId: "carol", tool: "write", grantedBy: "alex", grantedAt: 2, actions },
        { identityId: "carol", tool: "exec", grantedBy: "alex", grantedAt: 3, actions },
      ],
    });
  const clear = vi.fn(async () => true);
  const view = mountPeople({
    people: [profile("carol", "Carol")],
    toolGrants: result(["revoke"]),
    onClearToolGrants: clear,
  });
  const label = "Make Carol’s session tools permanent with a role";
  expect(view.query("button", label)).toBeNull();
  view.set({ toolGrants: result(["revoke", "makePermanent"]) });
  expect(view.query("button", label)).not.toBeNull();
  view.set({ onClearToolGrants: undefined });
  expect(view.query("button", label)).toBeNull();
  expect(clear).not.toHaveBeenCalled();
});

it("keeps the authors of the messages open after a click, without opening the section around", () => {
  const rows: ParticipantMessages[] = [
    { person: profile("alex", "Alex"), messages: 3 },
    { person: profile("carol", "Carol"), messages: 1 },
  ];
  const outside = vi.fn();
  const view = mountView(ParticipantMessagePreview, { rows });
  view.host.addEventListener("click", outside);
  const button = screen(view.host).button(/4/u);
  const name = button.getAttribute("aria-label");
  expect(button.getAttribute("aria-expanded")).toBe("false");
  button.click();
  view.set({});
  expect(button.getAttribute("aria-expanded")).toBe("true");
  const card = document.getElementById(button.getAttribute("aria-controls") ?? "")!;
  expect(card.textContent).toContain(name);
  expect(card.textContent).toContain("Alex");
  expect(card.textContent).toContain("Carol");
  button.click();
  view.set({});
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(outside).not.toHaveBeenCalled();
});
