import { projectChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import { createChatMobilePeopleMentions } from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type {
  HumanMentionAccess,
  HumanMentionRead,
} from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { settle } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { ChatMobilePeopleGrid } from "./chat-mobile-people-grid";
import { ChatPaneMobilePeople } from "./chat-mobile-people";
import { provideDetailsContext } from "./testing/details-fixture";
import { screen } from "./testing/screen";

/**
 * Port of the views in ui/src/pages/chat/chat-mobile-people.test.tsx. Its projection and its reads
 * come from modules that this app shares with ui/src.
 */
const human = (id: string, label: string) => ({
  type: "human" as const,
  id,
  label,
  identity: { type: "profile" as const, id },
});
const viewer = ({ identity, label }: Pick<ReturnType<typeof human>, "identity" | "label">) => ({
  id: identity.id,
  identity,
  name: label,
  watchedSessions: ["agent:main:chat"],
});
const owner = human("owner", "Avery Owner");
const alex = { identity: { type: "profile" as const, id: "profile-alex" }, label: "Alex Rivera" };

const users = [{ profileId: "profile-alex", displayName: "Alex Rivera", online: true }];

function projection(viewers = [viewer(owner), viewer(alex)]) {
  return projectChatMobilePeople({
    session: {
      createdActor: owner,
      owner: { actor: owner },
      participants: [
        { identity: owner.identity, label: owner.label },
        alex,
        alex,
        {
          identity: {
            type: "remote",
            pluginId: "chat",
            domain: "team",
            idKind: "user",
            id: "profile-alex",
          },
          label: "Alex Remote",
        },
      ],
      participantCount: 6,
    },
    sessionKey: "agent:main:chat",
    viewers,
    mentionableUsers: users,
  });
}

beforeEach(() => {
  provideDetailsContext();
});

it("lists everybody once and offers to mention only the people of this Gateway", async () => {
  const insert = vi.fn<HumanMentionRead["insert"]>(() => true);
  const dismiss = vi.fn();
  // SAFETY: the views read the outcome of a request, not who can be mentioned.
  const read = { result: { users: [], truncated: true }, insert } as unknown as HumanMentionRead;
  const access: HumanMentionAccess = { read: () => read, request: async () => read };
  const mentions = createChatMobilePeopleMentions(() => access);
  onTestFinished(mentions.activate());
  const view = mountView(
    ChatPaneMobilePeople,
    { people: projection(), peopleMentions: mentions, controls: "people-page" },
    { outputs: { dismiss } },
  );
  await settle();
  const page = screen(view.host);
  expect(view.host.querySelector("#people-page")).not.toBeNull();
  expect(page.texts("Owner")).toBe(1);
  expect(view.host.querySelectorAll(".chat-mobile-people__row")).toHaveLength(3);
  expect(page.texts("3 more people")).toBe(1);
  expect(page.query("button", "Mention Alex Remote")).toBeNull();
  expect(page.get("status").textContent).not.toBe("");

  page.button("Mention Alex Rivera").click();
  expect(insert).toHaveBeenCalledExactlyOnceWith("profile-alex");
  expect(dismiss).toHaveBeenCalledOnce();

  insert.mockReturnValue(false);
  page.button("Mention Alex Rivera").click();
  await settle();
  expect(dismiss, "stays open when the message did not take it").toHaveBeenCalledOnce();
  expect(mentions.status).toBe("insert-rejected");
  const alert = page.get("alert");
  expect(alert.textContent).toContain("Retry");
});

it("reports a failed lookup and asks again", async () => {
  // SAFETY: as above.
  const read = {
    result: { users: [], truncated: false },
    insert: () => true,
  } as unknown as HumanMentionRead;
  const request = vi
    .fn<HumanMentionAccess["request"]>()
    .mockRejectedValueOnce(new Error("Lookup failed"))
    .mockResolvedValueOnce(read);
  const access: HumanMentionAccess = { read: () => read, request };
  const mentions = createChatMobilePeopleMentions(() => access);
  onTestFinished(mentions.activate());
  const view = mountView(ChatPaneMobilePeople, {
    people: projection(),
    peopleMentions: mentions,
    controls: "people-page",
  });
  await settle();
  const page = screen(view.host);
  expect(page.get("alert").textContent).toContain("Lookup failed");
  page.button("Retry").click();
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
  expect(page.query("alert")).toBeNull();
});

it("shows who is there now in the header, and hands its button to the page", () => {
  const open = vi.fn();
  const crowd = ["Blair", "Casey", "Drew"].map((name) => viewer(human(name.toLowerCase(), name)));
  const view = mountView(
    ChatMobilePeopleGrid,
    { people: projection(), label: "Open people", expanded: false, controls: "people-page" },
    { outputs: { open } },
  );
  const button = screen(view.host).button("Open people");
  const avatars = () => view.host.querySelectorAll(".chat-mobile-people-grid__avatar").length;
  expect(avatars()).toBe(2);
  expect(button.getAttribute("aria-controls")).toBe("people-page");
  button.click();
  expect(open).toHaveBeenCalledExactlyOnceWith(button);
  view.set({ expanded: true, people: projection([viewer(owner), viewer(alex), ...crowd]) });
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(avatars()).toBe(3);
  expect(view.host.querySelector(".chat-mobile-people-grid__more")?.textContent).toBe("+2");
  view.set({ people: projection([viewer(owner)]) });
  expect(view.host.querySelector("button")).toBeNull();
});
