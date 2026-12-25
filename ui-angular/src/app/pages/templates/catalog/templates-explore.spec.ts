import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { describe, expect, it, vi } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  nextTurn,
  openTemplates,
  requestsOf,
  stubImageDecode,
  workflowOperator,
  type TemplatesFixture,
} from "./testing/templates-fixture";
import { templateCard, type TemplateShelf } from "./templates-explore";

const icon = (letter: string) => `https://clawhub.ai/api/v1/skill-icons/${letter.repeat(64)}`;
const searches = (request: TemplatesFixture["request"]) =>
  requestsOf(request, "templates.catalog.search").map(([, params]) => params);

function shelf(shelves: readonly TemplateShelf[], id: string): TemplateShelf {
  const found = shelves.find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`No shelf ${id}`);
  }
  return found;
}

function openCertifiedShelf() {
  const page = openTemplates({ templatesEnabled: false });
  const cards = Array.from({ length: 6 }, (_, index) => ({
    ...workflowOperator,
    packageName: `@openclaw/card-${index + 1}`,
    displayName: `Card ${index + 1}`,
    iconUrl: icon(String(index + 1)),
  }));
  const original = page.request.getMockImplementation()!;
  page.request.mockImplementation((method, params, options) =>
    method === "templates.catalog.search" &&
    params &&
    typeof params === "object" &&
    "overview" in params
      ? {
          entries: [],
          overview: {
            featured: [],
            sections: [
              {
                category: "productivity",
                entries: cards.slice(0, 4),
                additionalEntries: [...cards.slice(4), { ...workflowOperator, channel: "private" }],
              },
            ],
          },
        }
      : original(method, params, options),
  );
  page.setTemplatesEnabled(true);
  return page;
}

describe("Templates discovery", () => {
  it("shows official templates and opens their own address", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toEqual(["Workflow Operator"]));
    expect(requestsOf(page.request, "sessions.list")).toHaveLength(0);
    const productivity = shelf(page.shelves(), "productivity");
    expect(productivity).toMatchObject({ kind: "category", title: "Productivity" });
    productivity.select(productivity.entries[0]!);
    expect(page.navigate).toHaveBeenCalledWith("templates", {
      pathname: "/templates/packages/%40openclaw%2Fworkflow-operator",
      search: "?version=1.2.0",
    });
    expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
      overview: true,
      includeCategoryEntries: true,
      limit: 4,
    });
  });

  it("shows the full category without preloading decorative artwork a second time", async () => {
    const decode = stubImageDecode(async () => {});
    const page = openTemplates({ templateIconUrl: icon("e") });
    await waitForSettled(() => expect(page.shelves()).toHaveLength(1));
    expect(decode).toHaveBeenCalledOnce();
    shelf(page.shelves(), "productivity").viewAll!();
    await waitForSettled(() => expect(page.shelves()[0]?.kind).toBe("results"));
    expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
      category: "productivity",
    });
    expect(decode).toHaveBeenCalledOnce();
  });

  it("expands the visible cards to the complete public shelf without another request or artwork wait", async () => {
    const decode = stubImageDecode(async () => {});
    const page = openCertifiedShelf();
    await waitForSettled(() =>
      expect(page.names()).toEqual(["Card 1", "Card 2", "Card 3", "Card 4"]),
    );
    expect(searches(page.request)).toHaveLength(1);
    expect(decode).toHaveBeenCalledTimes(4);
    page.request.mockClear();
    shelf(page.shelves(), "productivity").viewAll!();
    expect(page.names()).toEqual(["Card 1", "Card 2", "Card 3", "Card 4", "Card 5", "Card 6"]);
    expect(page.shelves()[0]).toMatchObject({ kind: "results", title: "Productivity" });
    expect(page.request).not.toHaveBeenCalled();
    expect(decode).toHaveBeenCalledTimes(4);
    const explore = page.explore()!;
    expect(explore.categories().filter((chip) => chip.active)).toMatchObject([
      { label: "Productivity" },
    ]);

    explore.search("workflow");
    await waitForSettled(() => expect(page.names()).toEqual(["Workflow Operator"]));
    expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
      query: "workflow",
      category: "productivity",
    });
  });

  it.each(["expired shelf", "retired connection", "superseded shelf", "category chip"])(
    "reads the selected category from the Gateway: %s",
    async (selection) => {
      stubImageDecode(async () => {});
      const page = openCertifiedShelf();
      await waitForSettled(() => expect(page.names()).toHaveLength(4));
      const { viewAll } = shelf(page.shelves(), "productivity");
      if (selection === "expired shelf") {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(Date.now() + 60_000);
      } else if (selection === "retired connection") {
        page.setPhase("reconnecting");
        page.setPhase("connected");
      } else if (selection === "superseded shelf") {
        page.explore()!.selectCategory("health");
      }
      try {
        if (selection === "category chip") {
          page.explore()!.selectCategory("productivity");
        } else {
          viewAll!();
        }
        await waitForSettled(() => {
          expect(page.shelves()[0]?.kind).toBe("results");
          expect(page.names()).toEqual(["Workflow Operator"]);
        });
      } finally {
        vi.useRealTimers();
      }
      expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
        category: "productivity",
      });
    },
  );

  it("lists the categories in catalog order and filters by the selected slug", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    const chips = page.explore()!.categories();
    expect(chips.map((chip) => chip.label)).toEqual([
      "All",
      "Engineering",
      "Operations",
      "Household",
      "Entertainment",
      "Travel",
      "Productivity",
      "Research",
      "Health",
      "Sales",
      "Product",
      "Other",
    ]);
    page.explore()!.selectCategory("household");
    await waitForSettled(() =>
      expect(page.explore()!.state()).toMatchObject({
        status: "ready",
        shelves: [],
        emptyText: "No templates match your search.",
      }),
    );
    expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
      category: "household",
    });
  });

  it.each([false, true])(
    "returns from template details with the correct filters (Gateway identity changed: %s)",
    async (identityChanged) => {
      const page = openTemplates({}, workflowOperator.packageName);
      await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
      page.openCatalog();
      await waitForSettled(() => expect(page.names()).toHaveLength(1));
      page.explore()!.selectCategory("productivity");
      page.explore()!.search("workflow");
      await waitForSettled(() => expect(page.shelves()[0]?.kind).toBe("results"));
      expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
        query: "workflow",
        category: "productivity",
      });

      page.openPackage(workflowOperator.packageName);
      await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
      expect(page.explore()).toBeNull();
      if (identityChanged) {
        page.setRecoveryScope("another-gateway-identity");
        flush();
      }
      const before = searches(page.request).length;
      page.openCatalog();
      if (identityChanged) {
        await waitForSettled(() => expect(page.names()).toHaveLength(1));
        expect(page.explore()!.query()).toBe("");
        expect(page.explore()!.categories()[0]!.active).toBe(true);
        expect(searches(page.request).slice(before)).toEqual([
          { overview: true, limit: 4, includeCategoryEntries: true },
        ]);
        return;
      }
      await waitForSettled(() => expect(page.shelves()[0]?.kind).toBe("results"));
      expect(page.explore()!.query()).toBe("workflow");
      expect(
        page
          .explore()!
          .categories()
          .filter((chip) => chip.active),
      ).toMatchObject([{ slug: "productivity" }]);
      expect(searches(page.request).slice(before)).toEqual([
        { query: "workflow", category: "productivity" },
      ]);
    },
  );

  it("shows the overview again at once after a template, then its fresh copy", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toEqual(["Workflow Operator"]));
    const [first] = page.shelves();
    first!.select(first!.entries[0]!);
    await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
    const original = page.request.getMockImplementation()!;
    const fresh = createDeferredCore<unknown>();
    page.request.mockImplementation((method, params, options) =>
      method === "templates.catalog.search" ? fresh.promise : original(method, params, options),
    );
    page.openCatalog();
    await waitForSettled(() => expect(page.names()).toEqual(["Workflow Operator"]));
    fresh.resolve({
      overview: {
        featured: [{ ...workflowOperator, displayName: "Fresh operator" }],
        sections: [],
      },
    });
    await waitForSettled(() => expect(page.names()).toEqual(["Fresh operator"]));
    expect(page.shelves()[0]).toMatchObject({ kind: "featured", title: "Featured" });
  });

  it("does not bring the overview of another Gateway identity back", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    const [first] = page.shelves();
    first!.select(first!.entries[0]!);
    await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
    page.request.mockImplementation(() => new Promise(() => {}));
    page.setRecoveryScope("another-gateway-identity");
    page.openCatalog();
    await waitForSettled(() =>
      expect(page.explore()?.state()).toEqual({ status: "loading", overview: true }),
    );
    await nextTurn();
    flush();
    expect(page.names()).toEqual([]);
  });

  it("falls back to separate searches only for an unsupported overview and retires pending probes", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    const original = page.request.getMockImplementation()!;
    const retired = createDeferredCore<unknown>();
    let overviewReads = 0;
    page.request.mockImplementation((method, params, options) => {
      if (
        method === "templates.catalog.search" &&
        params &&
        typeof params === "object" &&
        Reflect.get(params, "overview")
      ) {
        return ++overviewReads === 1 ? { entries: [] } : retired.promise;
      }
      return original(method, params, options);
    });
    page.setPhase("reconnecting");
    expect(page.explore()!.state()).toEqual({ status: "idle" });
    expect(page.explore()!.searchDisabled()).toBe(true);
    page.setPhase("connected");
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    expect(page.request).toHaveBeenCalledWith("templates.catalog.search", {
      category: "productivity",
      limit: 4,
    });
    page.setPhase("reconnecting");
    page.setPhase("connected");
    await waitForSettled(() => expect(overviewReads).toBe(2));
    page.explore()!.search("missing");
    await waitForSettled(() =>
      expect(page.explore()!.state()).toMatchObject({
        emptyText: "No templates match your search.",
      }),
    );
    const reads = page.request.mock.calls.length;
    retired.resolve({ entries: [] });
    await nextTurn();
    expect(page.request.mock.calls).toHaveLength(reads);
    expect(page.names()).toEqual([]);
  });

  it("cancels a superseded search and ignores an older result", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    const original = page.request.getMockImplementation()!;
    const stale = createDeferredCore<unknown>();
    page.request.mockImplementation((method, params, options) => {
      const query = params && typeof params === "object" ? Reflect.get(params, "query") : undefined;
      return query === "stale"
        ? stale.promise
        : query === "fresh"
          ? { entries: [{ ...workflowOperator, displayName: "Fresh result" }] }
          : original(method, params, options);
    });
    vi.useFakeTimers();
    try {
      const explore = page.explore()!;
      explore.search("cancelled");
      explore.search("stale");
      expect(explore.state()).toEqual({ status: "loading", overview: false });
      await vi.advanceTimersByTimeAsync(149);
      expect(page.request).not.toHaveBeenCalledWith("templates.catalog.search", {
        query: "stale",
      });
      await vi.advanceTimersByTimeAsync(1);
      expect(page.request).toHaveBeenCalledWith("templates.catalog.search", { query: "stale" });
      expect(page.request).not.toHaveBeenCalledWith("templates.catalog.search", {
        query: "cancelled",
      });
      explore.search("fresh");
      await vi.advanceTimersByTimeAsync(150);
      expect(page.names()).toEqual(["Fresh result"]);
      stale.resolve({ entries: [workflowOperator] });
      await vi.advanceTimersByTimeAsync(0);
      expect(page.names()).toEqual(["Fresh result"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("retries the current query after a failed search", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    const original = page.request.getMockImplementation()!;
    let attempts = 0;
    page.request.mockImplementation((method, params, options) => {
      const query = params && typeof params === "object" ? Reflect.get(params, "query") : undefined;
      if (query !== "retry") {
        return original(method, params, options);
      }
      if (++attempts === 1) {
        throw new Error("Search temporarily unavailable");
      }
      return { entries: [workflowOperator] };
    });
    page.explore()!.search("retry");
    await waitForSettled(() =>
      expect(page.explore()!.state()).toEqual({
        status: "error",
        message: "Search temporarily unavailable",
      }),
    );
    page.explore()!.retry();
    await waitForSettled(() => expect(page.names()).toEqual(["Workflow Operator"]));
    expect(attempts).toBe(2);
    expect(page.explore()!.query()).toBe("retry");
  });

  it("says why the catalog cannot be read", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    const { hello } = page.context.gateway.snapshot;
    page.publish({
      hello: { ...hello!, auth: { ...hello!.auth!, scopes: [] } },
    });
    expect(page.explore()!.unavailable()).toBe(true);
    expect(page.explore()!.searchDisabled()).toBe(true);
    const reads = searches(page.request).length;
    page.explore()!.retry();
    expect(searches(page.request)).toHaveLength(reads);
  });
});

describe("Template artwork in the catalog", () => {
  it.each(["decoded", "failed"] as const)(
    "keeps the placeholders until first-screen artwork has %s",
    async (outcome) => {
      const artwork = createDeferredCore();
      const decode = stubImageDecode(() => artwork.promise);
      const page = openTemplates({ templateIconUrl: icon("b") });
      await waitForSettled(() => expect(decode).toHaveBeenCalledOnce());
      const preloaded = decode.mock.contexts[0] as HTMLImageElement;
      expect(preloaded.src).toBe(icon("b"));
      expect(preloaded.crossOrigin).toBe("anonymous");
      expect(preloaded.referrerPolicy).toBe("no-referrer");
      await nextTurn();
      expect(page.explore()!.state()).toEqual({ status: "loading", overview: true });
      if (outcome === "decoded") {
        artwork.resolve();
      } else {
        artwork.reject(new Error("decode failed"));
      }
      await waitForSettled(() => expect(page.names()).toEqual(["Workflow Operator"]));
    },
  );

  it("stops waiting for slow artwork after the reveal budget", async () => {
    vi.useFakeTimers();
    try {
      stubImageDecode(() => new Promise<void>(() => {}));
      const page = openTemplates({ templateIconUrl: icon("c") });
      flush();
      await vi.advanceTimersByTimeAsync(499);
      expect(page.names()).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(page.names()).toEqual(["Workflow Operator"]);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("describes what a card can do", () => {
  const idle = { addingPackageName: null, canAdd: true };
  expect(templateCard(workflowOperator, idle)).toEqual({
    reviewLabel: "Template details Workflow Operator",
    openDisabled: false,
    addLabel: "Add Workflow Operator",
    addText: "Add",
    addDisabled: false,
    adding: false,
  });
  expect(
    templateCard(workflowOperator, { ...idle, addingPackageName: workflowOperator.packageName }),
  ).toMatchObject({ addText: "Adding…", addDisabled: true, adding: true });
  expect(
    templateCard(workflowOperator, { ...idle, addingPackageName: "@openclaw/other" }),
  ).toMatchObject({ addText: "Add", addDisabled: true, adding: false });
  expect(templateCard({ ...workflowOperator, latestVersion: undefined }, idle)).toMatchObject({
    openDisabled: true,
    addDisabled: true,
  });
  expect(templateCard(workflowOperator, { ...idle, canAdd: false }).addDisabled).toBe(true);
});
