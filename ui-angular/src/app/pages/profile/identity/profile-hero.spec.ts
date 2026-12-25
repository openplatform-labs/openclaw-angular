import { t } from "@ui/i18n/index.ts";
import { expect, it } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { adaUser, openProfile } from "../testing/open-profile";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const clipper = { id: "clipper", name: "Clipper" };

it("shows the person who is signed in, and follows their name", async () => {
  const page = openProfile({ agents: [clipper] });
  await page.ready();
  const name = () => page.get(".profile-hero__name").textContent.trim();
  expect(name()).toBe("Ada");
  expect(page.get(".profile-hero__email").textContent.trim()).toBe("ada@example.test");
  expect(page.query("openclaw-viewer-avatar")).not.toBeNull();
  expect(page.get(".profile-hero").textContent).not.toContain("Clipper");

  page.publish({ selfUser: { ...adaUser, name: "Ada Lovelace" } });
  await page.settled(() => expect(name()).toBe("Ada Lovelace"));
});

it("follows a name that was cleared elsewhere while the field still has the old one", async () => {
  const page = openProfile();
  await page.ready();
  page.publish({ selfUser: { ...adaUser, name: undefined } });
  await page.settled(() =>
    expect(page.get(".profile-hero__name").textContent.trim()).toBe("ada@example.test"),
  );
});

it("names the owner of the gateway, who has neither a name nor an address", async () => {
  const page = openProfile({
    agents: [clipper],
    snapshot: {
      selfUser: { id: "gateway-owner", identity: { type: "profile", id: "gateway-owner" } },
    },
  });
  await page.settled(() =>
    expect(page.get(".profile-hero__name").textContent.trim()).toBe(t("nav.owner")),
  );
  expect(page.query(".profile-hero__email")).toBeNull();
});

it("shows the default agent on a connection without a person", async () => {
  const page = openProfile({ agents: [clipper], snapshot: { selfUser: null } });
  await page.settled(() =>
    expect(page.get(".profile-hero__name").textContent.trim()).toBe("Clipper"),
  );
  expect(page.get(".profile-hero__email").textContent.trim()).toBe("@clipper");
  expect(page.query("openclaw-viewer-avatar")).toBeNull();
  await page.settled(() =>
    expect(page.query(".profile-hero__avatar .identity-avatar__agent-face")).not.toBeNull(),
  );
});

it("shows the text of the agent when its picture does not load", async () => {
  const page = openProfile({
    agents: [
      {
        id: "main",
        identity: { name: "Molty", emoji: "🦞", avatarUrl: "data:image/png;base64,unloadable" },
      },
    ],
    snapshot: { selfUser: null },
  });
  const avatar = () => page.get(".profile-hero__avatar .identity-avatar--agent");
  await page.settled(() => expect(avatar().querySelector("img")).not.toBeNull());
  expect(avatar().classList).not.toContain("is-pending");

  avatar().querySelector("img")?.dispatchEvent(new Event("error"));
  await page.settled(() => expect(avatar().classList).toContain("is-fallback"));
  expect(avatar().getAttribute("data-avatar-state")).toBe("failed");
  expect(avatar().querySelector(".identity-avatar__text")?.getAttribute("data-avatar")).toBe("🦞");
});
