import { TestBed } from "@angular/core/testing";
import type { SessionCatalogSession } from "@openclaw/gateway-protocol";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { row } from "../session-data/testing/sidebar-fixture";
import { startSessionList } from "../sessions/testing/session-list-fixture";
import { catalog, catalogSession } from "./testing/catalog-fixture";

const ADOPTED = "agent:main:adopted";
const CATALOG_ROW = "[data-catalog-session-key]";

type Page = {
  sessions: SessionCatalogSession[];
  cursor?: string;
  error?: { code: string; message: string };
};

async function start(page: Page, options: { live?: Partial<GatewaySessionRow> } = {}) {
  const list = await startSessionList({
    rows: () => [row("a"), ...(options.live ? [row("adopted", options.live)] : [])],
    handlers: {
      "sessions.catalog.list": () => ({ catalogs: [] }),
      "sessions.patch": () => ({ ok: true }),
      "sessions.create": () => ({ ok: true }),
    },
  });
  const { settle, sidebar } = list;
  const publish = async ({ sessions, cursor, error }: Page) => {
    const { visibleHosts: _hosts, ...entry } = catalog(
      sessions,
      {},
      { nextCursor: cursor, ...(error ? { error, connected: false } : {}) },
    );
    sidebar.owner.sessionData.sessionCatalogs = [entry];
    sidebar.owner.sessionData.requestSessionDataUpdate();
    await settle();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(list.find('[data-session-section="catalog:codex"]')).not.toBeNull();
    });
  };
  await publish(page);
  const section = () => list.find('[data-session-section="catalog:codex"]')!;
  return { ...list, publish, section };
}

const many = (count: number, extra: Partial<SessionCatalogSession> = {}) =>
  Array.from({ length: count }, (_, index) => catalogSession(`thread-${index + 1}`, extra));

it("limits a computer to five sessions until the reader expands it", async () => {
  const { section, settle } = await start({ sessions: many(7) });
  const rows = () => section().querySelectorAll("[data-session-key]").length;
  const button = () =>
    section().querySelector<HTMLButtonElement>(".sidebar-session-pagination__button");
  for (const [count, label] of [
    [5, "Show more"],
    [7, "Show less"],
    [5, "Show more"],
  ] as const) {
    expect(rows()).toBe(count);
    expect(button()?.textContent?.trim()).toBe(label);
    button()?.click();
    await settle();
  }
});

it("shows no control for five sessions", async () => {
  const { section } = await start({ sessions: many(5) });
  expect(section().querySelectorAll(CATALOG_ROW)).toHaveLength(5);
  expect(section().querySelector(".sidebar-session-pagination__button")).toBeNull();
});

it("offers the next page of the catalog only after the rows that it already has", async () => {
  const { section, settle, sidebar } = await start({ sessions: many(7), cursor: "next" });
  const remote = () =>
    section().querySelector<HTMLButtonElement>('[data-session-catalog-load-more="codex"]');
  expect(remote()).toBeNull();
  section().querySelector<HTMLButtonElement>(".sidebar-session-pagination__button")?.click();
  await settle();
  expect(remote()?.textContent?.trim()).toBe("Show more");
  const load = vi
    .spyOn(sidebar.owner.sessionData, "loadMoreSessionCatalog")
    .mockResolvedValue(undefined);
  remote()?.click();
  expect(load).toHaveBeenCalledWith("codex");
});

it("groups sessions by project, and closes a project with its heading", async () => {
  const { section, settle, sidebar } = await start({
    sessions: [
      ...many(2, { cwd: "/workspace/openclaw", status: "active" }),
      catalogSession("other", { cwd: "/workspace/other" }),
    ],
  });
  sidebar.owner.catalogProjectGrouping = "project";
  sidebar.owner.invalidate();
  await settle();
  const heads = () => [
    ...section().querySelectorAll<HTMLButtonElement>(".sidebar-session-catalog-project__head"),
  ];
  expect(heads().map((head) => head.dataset["sessionCatalogProject"])).toContain(
    "project:/workspace/openclaw",
  );
  const head = heads().find((item) => item.title.includes("/workspace/openclaw"));
  expect(section().querySelectorAll(CATALOG_ROW)).toHaveLength(3);
  head?.click();
  await settle();
  expect(head?.ariaExpanded).toBe("false");
  expect(section().querySelectorAll(CATALOG_ROW)).toHaveLength(1);
});

it("says on its heading that the catalog cannot be read", async () => {
  const { section } = await start({
    sessions: [],
    error: { code: "unavailable", message: "Host offline" },
  });
  expect(section().querySelector('[data-session-catalog-error="codex"]')).not.toBeNull();
  expect(section().querySelector("[aria-label*='Host offline']")).not.toBeNull();
});

it("opens a session and its menu from the row", async () => {
  const { host, inputs, section, settle } = await start({ sessions: many(1) });
  const onNavigate = vi.fn();
  inputs.update((value) => ({ ...value, onNavigate }));
  await settle();
  const link = section().querySelector<HTMLAnchorElement>(`${CATALOG_ROW} a`);
  link?.click();
  expect(onNavigate).toHaveBeenCalledWith(
    "chat",
    expect.objectContaining({ pathname: new URL(link!.href).pathname }),
  );
  const more = section().querySelector<HTMLButtonElement>("[data-catalog-session-menu]");
  more?.click();
  await settle();
  expect(host.catalogMenu.trigger()).toBe(more);
  expect(more?.ariaExpanded).toBe("true");
  expect(section().querySelector(".sidebar-recent-session--menu-open")).not.toBeNull();
});

it("uses the color of the catalog only until a session of OpenClaw owns the row", async () => {
  const { publish, section } = await start(
    { sessions: [catalogSession("native", { color: "cyan" })] },
    { live: {} },
  );
  const colored = () =>
    section().querySelector<HTMLElement>(".sidebar-recent-session--colored") ?? undefined;
  expect(colored()?.style.getPropertyValue("--session-color")).toBe("var(--session-color-cyan)");
  await publish({ sessions: [catalogSession("native", { color: "cyan", sessionKey: ADOPTED })] });
  expect(section().querySelector(`[data-session-key="${ADOPTED}"]`)).not.toBeNull();
  expect(colored()).toBeUndefined();
});

it.each(["open", "closed"])(
  "keeps the focus of a row with an %s menu through its adoption and release",
  async (state) => {
    const { host, publish, section, settle } = await start(
      { sessions: [catalogSession("native")] },
      { live: {} },
    );
    const trigger = section().querySelector<HTMLButtonElement>("[data-catalog-session-menu]")!;
    trigger.focus();
    if (state === "open") {
      trigger.click();
      await settle();
    }
    expect(host.catalogMenu.isOpen()).toBe(state === "open");
    await publish({ sessions: [catalogSession("native", { sessionKey: ADOPTED })] });
    const link = () => section().querySelector<HTMLAnchorElement>(".sidebar-recent-session__link");
    expect(host.catalogMenu.isOpen()).toBe(false);
    expect(document.activeElement).toBe(link());
    const adopted = link();
    await publish({ sessions: [catalogSession("native")] });
    expect(link()).not.toBe(adopted);
    expect(document.activeElement).toBe(link());
  },
);
