import { row } from "../session-data/testing/sidebar-fixture";
import { startSessionList } from "./testing/session-list-fixture";

const ROW = 32;
const many = () => Array.from({ length: 120 }, (_, i) => row(`s${i}`, { updatedAt: 10_000 - i }));

/** The numbers of the rows in the document, in their order. */
const drawn = ({ all }: Awaited<ReturnType<typeof startLong>>) =>
  all("[data-session-window-key]").map((tree) =>
    Number(tree.dataset["sessionWindowKey"]?.replace("agent:main:s", "")),
  );

async function startLong(inputs = {}) {
  const harness = await startSessionList({ rows: many, height: 3 * ROW, inputs });
  // jsdom has no layout. In a browser the list moves up while it is scrolled.
  const list = harness.find(".sidebar-session-window")!;
  // SAFETY: the window reads only the top.
  list.getBoundingClientRect = () => ({ top: -harness.scroller.scrollTop }) as DOMRect;
  harness.sidebar.owner.setVisibleSessionLimit("ungrouped", 120);
  await harness.settle();
  return {
    ...harness,
    async scrollTo(index: number) {
      harness.scroller.scrollTop = index * ROW;
      harness.scroller.dispatchEvent(new Event("scroll"));
      await harness.settle();
    },
  };
}

it("draws the rows near the screen and keeps the room of the others", async () => {
  const list = await startLong();
  expect(drawn(list)).toEqual([0, 1, 2, 3, 4]);
  const room = () => list.find(".sidebar-session-window")?.style.paddingBlockEnd;
  expect(room()).toBe(`${115 * ROW}px`);
  await list.scrollTo(50);
  expect(drawn(list)).toEqual([48, 49, 50, 51, 52, 53, 54]);
  const [first, second] = list.all("[data-session-window-key]");
  expect(first?.style.marginBlockStart).toBe(`${48 * ROW}px`);
  expect(second?.style.marginBlockStart).toBe("0px");
  expect(first?.getAttribute("aria-posinset")).toBe("49");
  expect(room()).toBe(`${65 * ROW}px`);
});

it("keeps the open session, a selected one and the neighbours of the focus", async () => {
  const list = await startLong({ sessionKey: "agent:main:s100" });
  list.link("s1")!.focus();
  list.sidebar.owner.sessionOrganizer.startSessionDrag(
    list.sidebar.list().rows.find(({ label }) => label === "s4")!,
  );
  await list.scrollTo(50);
  expect(drawn(list)).toEqual([0, 1, 2, 4, 48, 49, 50, 51, 52, 53, 54, 100]);
  expect(document.activeElement).toBe(list.link("s1"));
});

it("continues where it was when it is drawn again", async () => {
  const list = await startLong();
  await list.scrollTo(40);
  expect(list.sidebar.scroll.readAnchor()).toEqual({ key: "agent:main:s40", offset: 0 });
});

it("expects two lines for the sessions of a channel, so that nothing moves", async () => {
  const { all, find } = await startSessionList({
    rows: () =>
      Array.from({ length: 12 }, (_, i) =>
        row(`whatsapp:group:g${i}`, { updatedAt: 100 - i, kind: "group" }),
      ),
    height: 3 * ROW,
  });
  const groups = '[data-session-section="groups"]';
  expect(all(`${groups} [data-session-window-key]`)).toHaveLength(5);
  expect(find(`${groups} .sidebar-session-window`)?.style.paddingBlockEnd).toBe(`${7 * 44}px`);
});
