import { Component, signal } from "@angular/core";
import type { GatewayAgentRow } from "@ui/api/types.ts";
import { expect, it } from "vitest";
import { clickOn, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { AgentScopeControl } from "./agent-scope-control";
import { createIdentityContext } from "./testing/identity-context";

prepareJsdomForPopovers();

@Component({
  imports: [AgentScopeControl],
  template: `
    <openclaw-agent-scope-control
      [agents]="agents()"
      [selection]="selection"
      [additionalAgentIds]="['retired']"
      [allowAll]="allowAll()"
    />
  `,
})
class Host {
  readonly agents = signal<GatewayAgentRow[]>([{ id: "main", name: "Main agent" }]);
  readonly allowAll = signal(true);
  readonly selection = createIdentityContext().selection;
}

it("limits the page to an agent as soon as there is more than one", async () => {
  const page = await renderPage(Host);
  const trigger = () => page.get(".picker-select__trigger");
  const values = () =>
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(
      (row) => row.dataset["value"],
    );
  const choose = async (value: string) => {
    clickOn(trigger());
    await page.settle();
    const offered = values();
    page.get(`[role="option"][data-value="${value}"]`).click();
    await page.settle();
    return offered;
  };
  expect(page.root.querySelector("openclaw-agent-select")).toBeNull();
  page.host.agents.set([
    { id: "main", name: "Main agent" },
    { id: "writer", name: "Writer" },
  ]);
  await page.settle();
  expect(trigger().getAttribute("aria-label")).toBe("Agent: All agents");
  expect(await choose("retired")).toEqual(["", "main", "retired", "writer"]);
  expect(page.host.selection.state).toEqual({ selectedId: null, scopeId: "retired" });
  expect(trigger().getAttribute("aria-label")).toBe("Agent: retired");
  await choose("");
  expect(page.host.selection.state.scopeId).toBeNull();
  // Someone else changes the scope.
  page.host.selection.setScope("writer");
  await page.settle();
  expect(trigger().getAttribute("aria-label")).toBe("Agent: Writer");
  page.host.allowAll.set(false);
  await page.settle();
  expect(await choose("main")).toEqual(["main", "retired", "writer"]);
  expect(page.host.selection.state.selectedId).toBe("main");
});
