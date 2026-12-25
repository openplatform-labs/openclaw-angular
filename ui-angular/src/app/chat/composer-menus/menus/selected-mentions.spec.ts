import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { describe, expect, it, vi } from "vitest";
import {
  fitMentions,
  resolveMentionInvitations,
  resolveSelectedMentions,
} from "./selected-mentions";

const text = "@Ada and @Grace, then @Ada again";
const mentions: HumanMention[] = [
  { profileId: "ada", start: 0, end: 4, access: "suggest" },
  { profileId: "grace", start: 9, end: 15 },
  { profileId: "ada", start: 22, end: 26, access: "suggest" },
];

it("names each person once", () => {
  expect(resolveSelectedMentions(text, mentions, new Map([["ada", "/ada.png"]]))).toEqual([
    { profileId: "ada", label: "@Ada", name: "Ada", avatarUrl: "/ada.png" },
    { profileId: "grace", label: "@Grace", name: "Grace", avatarUrl: undefined },
  ]);
});

describe("fitMentions", () => {
  const space = { gap: 4, moreWidth: 20 };

  it("shows everybody when the names fit without a count", () => {
    expect(fitMentions([40, 40], { ...space, available: 84 })).toEqual({
      visible: 2,
      firstMaxWidth: 84,
    });
  });

  it("leaves room for the count of the others", () => {
    expect(fitMentions([40, 40, 40], { ...space, available: 110 })).toEqual({
      visible: 2,
      firstMaxWidth: 86,
    });
  });

  it("always keeps the first name, which may be cut", () => {
    expect(fitMentions([200, 40], { ...space, available: 60 })).toEqual({
      visible: 1,
      firstMaxWidth: 36,
    });
  });
});

describe("invitations", () => {
  it("changes the level of a person everywhere in the text", () => {
    const change = vi.fn();
    const [ada, ...others] = resolveMentionInvitations(
      text,
      mentions,
      new Map([["ada", ["read", "suggest", "send"]]]),
      change,
    );
    expect(others).toHaveLength(0);
    expect(ada!.levels.map(({ level, checked }) => [level, checked])).toEqual([
      ["read", false],
      ["suggest", true],
      ["send", false],
    ]);
    ada!.select("send");
    expect(change).toHaveBeenCalledWith([
      { ...mentions[0], access: "send" },
      mentions[1],
      { ...mentions[2], access: "send" },
    ]);
  });

  it("offers no level that was not granted", () => {
    const change = vi.fn();
    const [ada] = resolveMentionInvitations(text, mentions, new Map(), change);
    expect(ada!.levels.map(({ level }) => level)).toEqual(["read", "suggest"]);
    ada!.select("send");
    expect(change).not.toHaveBeenCalled();
  });
});
