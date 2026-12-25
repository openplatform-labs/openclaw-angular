import type { ApplicationContext } from "@ui/app/context.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { connectedContext } from "../testing/activity-fixtures";
import { openActivityChat, presentActivityLink } from "./chat-return";

type Entry = Pick<NavigationHistoryEntry, "key" | "index" | "url">;

/** The history of the browser, which jsdom has no Navigation API for. */
class TestNavigation extends EventTarget {
  currentEntry: Entry = { key: "activity", index: 3, url: "https://ui.example.test/activity" };
  go(currentEntry: Entry): void {
    this.currentEntry = currentEntry;
    this.dispatchEvent(new Event("currententrychange"));
  }
}

const chat: Entry = { key: "chat", index: 4, url: "https://ui.example.test/chat/main/one" };
let navigation: TestNavigation;
let activity: Entry;
let context: ApplicationContext;
let feed: HTMLElement;

beforeEach(() => {
  navigation = new TestNavigation();
  activity = navigation.currentEntry;
  vi.stubGlobal("navigation", navigation);
  context = connectedContext();
  feed = document.createElement("div");
  feed.className = "activity-feed__main";
  feed.style.overflowY = "auto";
  document.body.append(feed);
});

afterEach(() => {
  feed.remove();
  vi.unstubAllGlobals();
});

function link() {
  const element = document.createElement("a");
  element.href = "/chat/main/one";
  feed.replaceChildren(element);
  return element;
}

function openFromRow() {
  feed.scrollTop = 320;
  openActivityChat(context, "row-one", link(), { pathname: "/chat/main/one" });
  expect(context.navigate).toHaveBeenLastCalledWith("chat", { pathname: "/chat/main/one" });
  feed.scrollTop = 0;
}

const layout = () => new Promise((resolve) => setTimeout(resolve, 60));

it("returns to the row that opened the chat, although the router writes the history later", async () => {
  openFromRow();
  await Promise.resolve();
  navigation.go(chat);
  navigation.go(activity);
  const other = link();
  presentActivityLink(context, "row-two", other);
  await layout();
  expect(document.activeElement).toBe(document.body);
  const row = link();
  presentActivityLink(context, "row-one", row);
  await waitForFast(() => expect(document.activeElement).toBe(row));
  expect(feed.scrollTop).toBe(320);
});

it("takes the focus over from the main region, where the shell puts it", async () => {
  const main = document.createElement("main");
  main.tabIndex = -1;
  document.body.append(main);
  main.append(feed);
  openFromRow();
  navigation.go(chat);
  navigation.go(activity);
  main.focus();
  const row = link();
  presentActivityLink(context, "row-one", row);
  await waitForFast(() => expect(document.activeElement).toBe(row));
  main.remove();
});

it("does not come back twice", async () => {
  openFromRow();
  navigation.go(chat);
  navigation.go(activity);
  const row = link();
  presentActivityLink(context, "row-one", row);
  await waitForFast(() => expect(document.activeElement).toBe(row));
  const again = link();
  expect(presentActivityLink(context, "row-one", again)).toBeUndefined();
});

it.each([
  ["another page was opened instead", () => navigation.go({ ...chat, url: "https://x.test/cron" })],
  [
    "the way back went through another entry",
    () => {
      navigation.go(chat);
      navigation.go({ key: "later", index: 5, url: "https://ui.example.test/cron" });
    },
  ],
])("forgets the row when %s", (_reason, leave) => {
  openFromRow();
  leave();
  navigation.go(activity);
  expect(presentActivityLink(context, "row-one", link())).toBeUndefined();
});

it.each(["pointerdown", "keydown", "wheel"])(
  "leaves the page to a user who acts first (%s)",
  (type) => {
    openFromRow();
    navigation.go(chat);
    navigation.go(activity);
    window.dispatchEvent(new Event(type));
    expect(presentActivityLink(context, "row-one", link())).toBeUndefined();
  },
);

it("does not take the focus away from another control", async () => {
  openFromRow();
  navigation.go(chat);
  navigation.go(activity);
  const field = document.createElement("input");
  document.body.append(field);
  field.focus();
  presentActivityLink(context, "row-one", link());
  await layout();
  expect(document.activeElement).toBe(field);
  field.remove();
});
