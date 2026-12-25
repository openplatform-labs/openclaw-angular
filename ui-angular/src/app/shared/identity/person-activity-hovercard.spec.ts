import { Component, inject, Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { mountPersonActivityCard, type PersonCardState } from "./person-activity-hovercard";

prepareJsdomForPopovers();

@Component({ template: "" })
class Owner {
  readonly injector = inject(Injector);
}

it("fills and names a card, keeps it through updates and leaves nothing behind", async () => {
  const { injector } = TestBed.createComponent(Owner).componentInstance;
  const card = document.createElement("div");
  document.body.append(card);
  const state = signal<PersonCardState>({ status: "loading", name: "Ada" });
  const release = mountPersonActivityCard(card, state, injector);
  expect(card.querySelector('[role="status"]')!.textContent.trim()).toBe("Loading…");
  const known = {
    user: { id: "ada", name: "Ada Lovelace", watchedSessions: [] },
    sessionData: undefined,
    watchAgentId: "main",
    mainKey: "main",
    globalScope: false,
    routing: { basePath: "", navigate: vi.fn() },
    openSession: vi.fn(),
  };
  state.set(known);
  await vi.waitFor(() => expect(card.getAttribute("aria-label")).toBe("Activity for Ada Lovelace"));
  const contents = card.querySelector(".person-activity-card");
  state.set({ ...known, ariaName: "Ada", user: { ...known.user, name: "Countess" } });
  await vi.waitFor(() => expect(card.querySelector("h2")!.textContent).toBe("Countess"));
  expect(card.getAttribute("aria-label")).toBe("Activity for Ada");
  expect(card.querySelector(".person-activity-card")).toBe(contents);
  release();
  expect(card.childElementCount).toBe(0);
  card.remove();
});
