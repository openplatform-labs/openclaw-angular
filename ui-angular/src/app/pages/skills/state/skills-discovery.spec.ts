import type { SkillsSearchResult } from "@openclaw/gateway-protocol";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { waitForSettled } from "../../agents/state/testing/page-root";
import {
  createReport,
  mountSkills,
  remoteSkill,
  type MountedSkills,
} from "./testing/skills-page-fixture";

type SearchAnswer = SkillsSearchResult | Promise<SkillsSearchResult>;
const results = (...slugs: string[]) => ({
  results: slugs.map((slug) => remoteSkill("alice", slug, slug)),
});
const shown = ({ page }: MountedSkills) =>
  page.state().clawhubSearchResults?.map(({ slug }) => slug) ?? null;
const type = ({ page }: MountedSkills, query: string) => {
  page.discovery.changeQuery(query);
  page.discovery.submitQuery();
};

it("searches after a pause in typing, or at once when submitted", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => void vi.useRealTimers());
  const search = vi.fn((_params?: unknown): SearchAnswer => results("first"));
  const { page } = mountSkills({ "skills.search": search }, "discovery");
  await vi.advanceTimersByTimeAsync(0);
  expect(search).toHaveBeenCalledExactlyOnceWith({ limit: 20 });
  page.discovery.changeQuery("re");
  await vi.advanceTimersByTimeAsync(200);
  page.discovery.changeQuery("rep");
  await vi.advanceTimersByTimeAsync(299);
  expect(search).toHaveBeenCalledOnce();
  expect(page.discovery.read()).toEqual({ pending: true, error: null });
  await vi.advanceTimersByTimeAsync(1);
  expect(search).toHaveBeenLastCalledWith({ query: "rep", limit: 20 });
  expect(page.discovery.read().pending).toBe(false);

  page.discovery.changeQuery("repo");
  page.discovery.submitQuery();
  page.discovery.submitQuery();
  await vi.advanceTimersByTimeAsync(0);
  expect(search).toHaveBeenCalledTimes(3);
  expect(search).toHaveBeenLastCalledWith({ query: "repo", limit: 20 });
  page.discovery.submitQuery();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(search).toHaveBeenCalledTimes(3);
});

it("keeps the results while a skill is open", async () => {
  const search = vi.fn((): SearchAnswer => results("repo"));
  const mounted = mountSkills(
    { "skills.search": search, "skills.detail": () => ({ skill: null }) },
    "discovery",
  );
  await waitForSettled(() => expect(shown(mounted)).toEqual(["repo"]));
  const before = mounted.page.state().clawhubSearchResults;
  mounted.page.pages.openClawHub("@alice/repo");
  await waitForSettled(() => expect(mounted.page.discovery.detail().pending).toBe(false));
  mounted.page.pages.close();
  expect(mounted.page.state().clawhubSearchResults).toBe(before);
  expect(search).toHaveBeenCalledOnce();
});

it("returns to the overview while refreshing it, but never across a reconnect", async () => {
  const refresh = Promise.withResolvers<SkillsSearchResult>();
  const search = vi
    .fn((): SearchAnswer => new Promise<never>(() => {}))
    .mockReturnValueOnce(results("first"))
    .mockReturnValueOnce(results("repo"))
    .mockReturnValueOnce(refresh.promise)
    .mockReturnValueOnce(results("repo"));
  const mounted = mountSkills(
    { "skills.search": search, "skills.status": () => createReport([]) },
    "discovery",
  );
  await waitForSettled(() => expect(shown(mounted)).toEqual(["first"]));
  type(mounted, "repo");
  await waitForSettled(() => expect(shown(mounted)).toEqual(["repo"]));
  type(mounted, "");
  expect(shown(mounted)).toEqual(["first"]);
  expect(mounted.page.discovery.read().pending).toBe(false);
  await waitForSettled(() => expect(search).toHaveBeenCalledTimes(3));
  refresh.resolve(results("new"));
  await waitForSettled(() => expect(shown(mounted)).toEqual(["new"]));
  type(mounted, "repo");
  await waitForSettled(() => expect(shown(mounted)).toEqual(["repo"]));
  mounted.publish({ phase: "reconnecting" });
  mounted.publish({ phase: "connected" });
  await waitForSettled(() => expect(search).toHaveBeenCalledTimes(5));
  type(mounted, "");
  await waitForSettled(() => expect(search).toHaveBeenCalledTimes(6));
  expect(shown(mounted)).toBeNull();
  expect(mounted.page.discovery.read().pending).toBe(true);
});

it("drops a restored overview that could not be refreshed, and retries without its cursor", async () => {
  const failed = Promise.withResolvers<never>();
  const overview = vi
    .fn((): SearchAnswer => results("fresh"))
    .mockReturnValueOnce({ ...results("repo"), nextCursor: "old" })
    .mockReturnValueOnce(failed.promise);
  const search = vi.fn((params?: unknown): SearchAnswer =>
    JSON.stringify(params).includes("query") ? results() : overview(),
  );
  const mounted = mountSkills({ "skills.search": search }, "discovery");
  await waitForSettled(() => expect(shown(mounted)).toEqual(["repo"]));
  type(mounted, "other");
  await waitForSettled(() => expect(shown(mounted)).toEqual([]));
  type(mounted, "");
  expect(shown(mounted)).toEqual(["repo"]);
  failed.reject(new Error("Feed unavailable"));
  await waitForSettled(() =>
    expect(mounted.page.discovery.read()).toEqual({
      pending: false,
      error: new Error("Feed unavailable"),
    }),
  );
  expect(shown(mounted)).toBeNull();
  mounted.page.discovery.retry();
  await waitForSettled(() => expect(shown(mounted)).toEqual(["fresh"]));
  expect(overview).toHaveBeenCalledTimes(3);
  expect(search).toHaveBeenLastCalledWith({ limit: 20 });
});

it("adds pages, and repeats only the page that failed", async () => {
  const research = { slug: "research", label: "Research" };
  const search = vi
    .fn((_params?: unknown): SearchAnswer => results("third"))
    .mockReturnValueOnce(results("overview"))
    .mockReturnValueOnce({ ...results("first"), nextCursor: "2" })
    .mockReturnValueOnce({ ...results("second"), nextCursor: "3" })
    .mockImplementationOnce(() => {
      throw new Error("Page unavailable");
    });
  const mounted = mountSkills({ "skills.search": search }, "discovery");
  const { discovery } = mounted.page;
  await waitForSettled(() => expect(shown(mounted)).toEqual(["overview"]));
  discovery.selectCategory(research);
  discovery.selectCategory({ ...research });
  await waitForSettled(() => expect(shown(mounted)).toEqual(["first"]));
  expect(discovery.nextPage()).toEqual({ cursor: "2", initial: true });
  discovery.loadMore();
  discovery.loadMore();
  await waitForSettled(() => expect(shown(mounted)).toEqual(["first", "second"]));
  expect(discovery.nextPage()).toEqual({ cursor: "3", initial: false });
  discovery.loadMore();
  await waitForSettled(() => expect(discovery.read().error).toEqual(new Error("Page unavailable")));
  expect(shown(mounted)).toEqual(["first", "second"]);
  discovery.retry();
  await waitForSettled(() => expect(shown(mounted)).toEqual(["first", "second", "third"]));
  expect(discovery.nextPage()).toBeNull();
  expect(search.mock.calls.map(([params]) => params)).toEqual([
    { limit: 20 },
    { category: "research", limit: 20 },
    { category: "research", cursor: "2", limit: 20 },
    { category: "research", cursor: "3", limit: 20 },
    { category: "research", cursor: "3", limit: 20 },
  ]);
});

it("reads categories only where they are offered, and retries them independently", async () => {
  const research = { slug: "research", label: "Research" };
  const categories = vi
    .fn((): unknown => ({ categories: [research] }))
    .mockImplementationOnce(() => {
      throw new Error("Directory unavailable");
    });
  const mounted = mountSkills({ "skills.categories": categories }, "discovery");
  const { discovery } = mounted.page;
  expect(discovery.categories()).toEqual({ categories: [] });
  expect(categories).not.toHaveBeenCalled();
  mounted.publish({ hello: gatewayHelloForMethods(["skills.categories"]) });
  expect(discovery.categories()).toBeNull();
  await waitForSettled(() =>
    expect(discovery.categories()).toEqual({ categories: [], error: "Directory unavailable" }),
  );
  const searches = mounted.calls("skills.search").length;
  discovery.retryCategories();
  await waitForSettled(() => expect(discovery.categories()).toEqual({ categories: [research] }));
  expect(mounted.calls("skills.search")).toHaveLength(searches);
});

it("does not search in skill settings", async () => {
  const mounted = mountSkills({ "skills.status": () => createReport() }, "settings");
  await waitForSettled(() => expect(mounted.page.libraryEntries()).toEqual([]));
  mounted.page.discovery.changeQuery("");
  expect(mounted.calls("skills.search")).toEqual([]);
});

it("loads the icons of the shown results, and forgets them with the page", async () => {
  const fetchIcon = vi.fn<typeof fetch>(
    async () => new Response("icon", { headers: { "content-type": "image/png" } }),
  );
  vi.stubGlobal("fetch", fetchIcon);
  onTestFinished(() => void vi.unstubAllGlobals());
  const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:icon");
  const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
  onTestFinished(() => [createUrl, revokeUrl].forEach((spy) => spy.mockRestore()));
  const icon = "https://clawhub.ai/icons/repo.png";
  const mounted = mountSkills(
    { "skills.search": () => ({ results: [{ ...remoteSkill(), icon }, remoteSkill("bob")] }) },
    "discovery",
  );
  mounted.context.gateway.connection.gatewayUrl = location.origin.replace("http", "ws");
  await waitForSettled(() =>
    expect(mounted.page.state().clawhubIconUrls).toEqual({ [icon]: "blob:icon" }),
  );
  expect(fetchIcon).toHaveBeenCalledOnce();
  mounted.close();
  expect(revokeUrl).toHaveBeenCalledWith("blob:icon");
});
