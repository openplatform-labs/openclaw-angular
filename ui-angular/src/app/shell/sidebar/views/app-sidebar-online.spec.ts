import type { PresenceEntry } from "@ui/api/types.ts";
import { AppSidebarOnline } from "./app-sidebar-online";
import { page } from "../session-data/testing/sidebar-fixture";
import { openMenu, startView } from "./testing/view-fixture";

const COUNTS = [
  { profileId: "ada", open: 7, running: 1 },
  { profileId: "bea", open: 3, running: 2 },
];

function profile(id: string, idle = false): PresenceEntry {
  return {
    instanceId: `tab-${id}`,
    ts: Date.now(),
    lastActivityAt: Date.now() - (idle ? 180_000 : 0),
    user: { id, identity: { type: "profile", id }, name: id },
  };
}

const PEOPLE = () => [profile("ada"), profile("bea", true), profile("cy")];
const RAW: PresenceEntry = {
  instanceId: "raw",
  ts: Date.now(),
  user: { id: "raw", name: "Raw Ada" },
};

async function start(options: { counts?: () => unknown; people?: PresenceEntry[] } = {}) {
  const { counts = () => COUNTS, people = PEOPLE() } = options;
  const view = await startView(AppSidebarOnline, {
    handlers: {
      "sessions.list": async (params) =>
        (params as { includeOwnerSessionCounts?: boolean }).includeOwnerSessionCounts
          ? { ...page([]), ownerSessionCounts: await counts() }
          : page([]),
      "sessions.groups.list": () => ({ groups: [], sectionOrder: [] }),
    },
    inputs: { navigationView: "online" },
  });
  const publish = (entries: PresenceEntry[]) =>
    view.emit("presence", {
      reset: true,
      version: 1,
      keys: entries.map(({ instanceId }) => instanceId),
      presence: entries,
    });
  await publish(people);
  const person = (name: string) => {
    const row = view
      .all(".sidebar-online__person")
      .find(
        (entry) =>
          entry.querySelector(".sidebar-online__person-name")?.textContent?.trim() === name,
      );
    if (!row) {
      throw new Error(`Missing person: ${name}`);
    }
    return row;
  };
  return {
    ...view,
    publish,
    person,
    people: view.sidebar.owner.people,
    names: () => view.texts(".sidebar-online__person-name"),
    counts: (name: string) =>
      [...person(name).querySelectorAll("[data-session-count]")].map((cell) =>
        cell.textContent?.trim(),
      ),
  };
}

it("shows who is here, with what they do, how much they have open, and in which order", async () => {
  const { counts, find, names, person, until } = await start({ people: [...PEOPLE(), RAW] });
  await until(() => expect(counts("ada")).toEqual(["1", "7"]));
  expect(names()).toEqual(["ada", "cy", "bea", "Raw Ada"]);
  expect(counts("bea")).toEqual(["2", "3"]);
  expect(person("cy").querySelector(".sidebar-online__counts")).toBeNull();
  for (const [name, activity, description] of [
    ["ada", "active", "Online · Active"],
    ["bea", "idle", "Online · Idle"],
    ["Raw Ada", "unknown", "Online · Session counts unavailable"],
  ] as const) {
    expect(person(name).dataset["presenceActivity"]).toBe(activity);
    expect(person(name).getAttribute("aria-description")).toContain(description);
    expect(
      person(name).querySelector(
        '.sidebar-online__avatar[aria-hidden="true"] openclaw-viewer-avatar',
      ),
    ).not.toBeNull();
  }
  expect(person("cy").getAttribute("aria-description")).toContain("0 open sessions, 0 running");
  expect(person("Raw Ada").title).toBe("Session counts unavailable");
  expect(person("Raw Ada").tagName).toBe("BUTTON");
  expect(person("ada").querySelector('[data-session-count="open"]')?.getAttribute("title")).toBe(
    "7\u00a0open",
  );
  expect(find(".sidebar-online .sidebar-recent-sessions__label-text").textContent).toBe("Online");
});

it("filters and sorts people without asking the Gateway again", async () => {
  const { counts, names, people, socket, until } = await start();
  await until(() => expect(counts("ada")).toEqual(["1", "7"]));
  const reads = socket.requests.length;
  for (const [sort, expected] of [
    ["running", ["bea", "ada", "cy"]],
    ["name", ["ada", "bea", "cy"]],
    ["open", ["ada", "bea", "cy"]],
  ] as const) {
    people.set("sortMode", sort);
    await until(() => expect(names()).toEqual(expected));
  }
  people.set("statusFilter", "running");
  await until(() => expect(names()).toEqual(["ada", "bea"]));
  expect(socket.requests).toHaveLength(reads);
});

it("says why the list is empty, and recovers", async () => {
  const pending = Promise.withResolvers<typeof COUNTS>();
  const { find, names, people, until } = await start({ counts: () => pending.promise });
  people.set("statusFilter", "running");
  const hint = () => find(".sidebar-session-empty-hint").textContent;
  await until(() => expect(hint()).toBe("Session counts unavailable"));
  pending.resolve([]);
  await until(() => expect(hint()).toBe("No people match this filter"));
  people.resetView();
  await until(() => expect(names()).toEqual(["ada", "cy", "bea"]));
});

it("does not turn failed counts into zero and retries them", async () => {
  let failed = false;
  const { all, counts, find, person, sidebar, until } = await start({
    counts: () => {
      if (!failed) {
        failed = true;
        throw new Error("Summary unavailable");
      }
      return COUNTS;
    },
  });
  const { ownerCounts } = sidebar.owner.sessionData;
  await until(() => expect(ownerCounts.error).toContain("Summary unavailable"));
  expect(counts("cy")).toEqual([]);
  expect(person("cy").getAttribute("aria-description")).toContain("Session counts unavailable");
  await until(() => find(".sidebar-online__retry").click());
  await until(() => expect(all(".sidebar-online__retry")).toEqual([]));
  expect(counts("ada")).toEqual(["1", "7"]);
});

it("opens the activity of a person and one menu for all rows", async () => {
  const { find, onNavigate, person, sidebar, until } = await start();
  const link = person("ada");
  expect(link.getAttribute("href")).toContain("ada");
  link.click();
  expect(onNavigate).toHaveBeenCalledWith("activity", expect.anything());

  person("bea").dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }),
  );
  await until(() => expect([...openMenu().keys()]).toEqual(["pin", "activity", "new-tab", "copy"]));
  expect(find('[role="menu"]').getAttribute("aria-label")).toContain("bea");
  const write = vi.spyOn(sidebar.owner.sessionOrganizer, "writeSidebarEntryAt");
  openMenu().get("pin")?.click();
  expect(write).toHaveBeenCalledWith("person:bea");
});

it("closes the menu when its person leaves", async () => {
  const { all, publish, until } = await start();
  const triggers = () => all<HTMLButtonElement>(".sidebar-online__menu-trigger");
  await until(() => expect(triggers()).toHaveLength(3));
  triggers()[0]?.click();
  await until(() => expect(openMenu().size).toBe(4));
  await publish(PEOPLE().slice(1));
  await until(() => expect(openMenu().size).toBe(0));
  expect(triggers()).toHaveLength(2);
});

describe("the card of a person", () => {
  const card = () => document.querySelector<HTMLElement>(".person-activity-hovercard");
  const openCard = async () => {
    const view = await start({ people: [...PEOPLE(), RAW] });
    // The card belongs to a person inside the sidebar, which TestBed took out of the page.
    document.body.append(view.element);
    view.element.append(view.content);
    const trigger = view.person("Raw Ada");
    trigger.click();
    await vi.waitFor(() => expect(card()?.textContent).toContain("Raw Ada"), { timeout: 10_000 });
    return { ...view, trigger };
  };

  it("opens by a click, follows the person and closes by the next click", async () => {
    const { publish, trigger, until } = await openCard();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(card()?.getAttribute("aria-label")).toBe("Activity for Raw Ada");
    const opened = card();
    await publish([...PEOPLE(), { ...RAW, user: { id: "raw", name: "Ada Raw" } }]);
    await until(() => expect(card()?.textContent).toContain("Ada Raw"));
    expect(card()).toBe(opened);
    trigger.click();
    await until(() => expect(card()).toBeNull());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes with Escape, with the menus of the sidebar and with the connection", async () => {
    const { inputs, settle, sidebar, trigger, until } = await openCard();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await until(() => expect(card()).toBeNull());

    trigger.click();
    await until(() => expect(card()).not.toBeNull());
    expect(sidebar.owner.dismissTransientMenus()).toBe(true);
    expect(sidebar.owner.dismissTransientMenus()).toBe(false);
    await until(() => expect(card()).toBeNull());

    trigger.click();
    await until(() => expect(card()).not.toBeNull());
    inputs.update((value) => ({ ...value, connected: false }));
    await settle();
    await until(() => expect(card()).toBeNull());
  });

  it("leaves the link to the activity page alone", async () => {
    const { person, settle } = await start();
    person("ada").click();
    await settle();
    expect(card()).toBeNull();
  });
});
