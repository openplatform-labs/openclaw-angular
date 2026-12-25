import { mountSidebar } from "../frame/testing/sidebar-frame-fixture";
import { row } from "../session-data/testing/sidebar-fixture";

it("names the filter, marks it when it hides sessions, and starts a session", async () => {
  const mounted = await mountSidebar({
    handlers: { "sessions.create": () => ({}) },
    rows: () => [row("a")],
  });
  await mounted.until(() => mounted.get(".sidebar-session-sort"));
  const filter = mounted.get<HTMLButtonElement>(".sidebar-session-sort");
  expect(filter.getAttribute("aria-label")).toBe("Filter & sort · Active");
  expect(filter.classList).not.toContain("sidebar-session-sort--filtered");
  mounted.host.owner.sessionsStatusFilter = "all";
  mounted.host.owner.invalidate();
  await mounted.settle();
  expect(filter.classList).toContain("sidebar-session-sort--filtered");
  await mounted.click(filter);
  expect(filter.getAttribute("aria-expanded")).toBe("true");
  expect(mounted.get('a[aria-label="New session"]').getAttribute("href")).toContain("/new");
  expect(mounted.get(".sidebar-panel-header__title").textContent).toBe("Sessions");
});
