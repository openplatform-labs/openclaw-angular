import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { renderPage } from "../floating/testing/fixture";
import { AgentRowChip } from "./agent-row-chip";
import { createIdentityContext } from "./testing/identity-context";

@Component({
  imports: [AgentRowChip],
  template: `<openclaw-agent-row-chip [agentId]="id()" />`,
})
class Host {
  readonly id = signal<string | null>("reviewer");
}

it("names the agent of a row with its id, also one that is gone, and the default agent", async () => {
  const { context } = createIdentityContext({
    agents: [
      { id: "main", name: "Gardener" },
      { id: "reviewer", name: "Reviewer", identity: { emoji: "🦉" } },
    ],
  });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const page = await renderPage(Host);
  const chip = () => page.get(".agent-row-chip");
  expect(chip().getAttribute("aria-label")).toBe("Reviewer (agent:reviewer)");
  expect(chip().textContent.trim()).toBe("Reviewer");
  expect(page.get(".identity-avatar__text").dataset["avatar"]).toBe("🦉");
  page.host.id.set("retired");
  await page.settle();
  expect(chip().title).toBe("agent:retired");
  page.host.id.set(null);
  await page.settle();
  expect(chip().dataset["agentId"]).toBe("main");
  expect(chip().textContent.trim()).toBe("Gardener");
});
