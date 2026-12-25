import { afterEach, describe, expect, it } from "vitest";
import { resolveAgentsRouteLocation, loadAgentsRouteData } from "./route";
import { createPageFixture, type PageFixture } from "./testing/page-fixture";

const location = (url: string) => {
  const { pathname, search, hash } = new URL(url, "https://control.test");
  return { pathname, search, hash };
};
let fixture: PageFixture | undefined;
afterEach(() => {
  fixture?.dispose();
  fixture = undefined;
});

describe("resolveAgentsRouteLocation", () => {
  it.each([
    ["/settings/agents", null, "overview"],
    ["/settings/agents/research", "research", "overview"],
    ["/settings/agents/research/overview", "research", "overview"],
    ["/settings/agents/research/files", "research", "files"],
  ])("reads %s without rewriting it", (url, requestedAgentId, panel) => {
    expect(resolveAgentsRouteLocation(location(url))).toEqual({
      location: location(url),
      requestedAgentId,
      panel,
    });
  });

  it.each([
    [
      "/settings/agents?agent=team.writer&probe=1#catalog",
      "",
      "team.writer",
      "overview",
      "/settings/agents/team%2Ewriter?probe=1#catalog",
    ],
    [
      "/settings/agents/research/tools?agent=main&probe=1",
      "",
      "research",
      "tools",
      "/settings/agents/research/tools?probe=1",
    ],
    [
      "/ui/settings/agents/research/unknown?probe=1#files",
      "/ui",
      "research",
      "overview",
      "/ui/settings/agents/research?probe=1#files",
    ],
    ["/settings/agents?agent=team%2Fwriter", "", null, "overview", "/settings/agents"],
    ["/settings/agents?agent=.", "", null, "overview", "/settings/agents"],
    ["/settings/agents?agent=..", "", null, "overview", "/settings/agents"],
  ])("gives %s its current address", (url, basePath, requestedAgentId, panel, canonical) => {
    expect(resolveAgentsRouteLocation(location(url), basePath)).toEqual({
      location: location(url),
      requestedAgentId,
      panel,
      canonicalLocation: location(canonical),
    });
  });
});

it("records the selection the address was read against", async () => {
  fixture = await createPageFixture();
  const { context } = fixture;
  const data = await loadAgentsRouteData(context, location("/settings/agents/writer"));
  expect(data.selectionIntentRevision).toBe(context.settingsAgentSelection.intentRevision);
  fixture.select("main");
  expect(data.selectionIntentRevision).not.toBe(context.settingsAgentSelection.intentRevision);
});
