import { Component, signal, viewChild } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickOn, focused, press, renderPage, type Page } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { AgentSelect, type AgentSelectOption } from "./agent-select";

prepareJsdomForPopovers();

const agent = (id: string, extra: Partial<AgentSelectOption> = {}): AgentSelectOption => ({
  value: id,
  label: id[0]!.toUpperCase() + id.slice(1),
  agent: { id },
  ...extra,
});

@Component({
  imports: [AgentSelect],
  template: `
    <openclaw-agent-select
      triggerId="agent"
      label="Agent"
      [menuLabel]="menuLabel()"
      [placeholder]="placeholder()"
      [options]="options()"
      [value]="value()"
      [disabled]="disabled()"
      [loading]="loading()"
      [variant]="variant()"
      (valueChange)="changed($event)"
      (opened)="opened()"
      (closed)="closed()"
      (shownAgents)="shown($event)"
    />
  `,
})
class Host {
  readonly select = viewChild.required(AgentSelect);
  readonly options = signal<AgentSelectOption[]>([
    { value: "", label: "All agents", icon: "users" },
    agent("main", { badge: "Default", description: "Works in the garden" }),
    agent("owl", { agent: { id: "owl", identity: { emoji: "🦉" } } }),
    agent("reviewer", { disabled: true }),
  ]);
  readonly value = signal<string | null>("main");
  readonly menuLabel = signal("");
  readonly placeholder = signal("");
  readonly disabled = signal(false);
  readonly loading = signal(false);
  readonly variant = signal<"default" | "compact">("default");
  readonly changed = vi.fn<(value: string) => void>((value) => this.value.set(value));
  readonly opened = vi.fn();
  readonly closed = vi.fn();
  readonly shown = vi.fn<(ids: readonly string[]) => void>();
}

let page: Page<Host>;
const trigger = () => page.get("#agent") as HTMLButtonElement;
const row = (value: string) => page.get(`[role="option"][data-value="${value}"]`);
const name = () => trigger().getAttribute("aria-label");
const open = async () => {
  trigger().focus();
  clickOn(trigger());
  await page.settle();
};

describe("AgentSelect", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("shows the agent with its avatar and its badge", async () => {
    expect(name()).toBe("Agent: Main, Default");
    expect(trigger().querySelector("openclaw-agent-identity-avatar svg")).not.toBeNull();
    page.host.value.set("owl");
    await page.settle();
    expect(name()).toBe("Agent: Owl");
    expect(trigger().querySelector<HTMLElement>(".identity-avatar__text")!.dataset["avatar"]).toBe(
      "🦉",
    );
    page.host.value.set("");
    await page.settle();
    expect(name()).toBe("Agent: All agents");
    expect(trigger().querySelector(".agent-select__avatar--icon")).not.toBeNull();
  });

  it("has the class names that plugins style", () => {
    expect(trigger().className).toBe("picker-select__trigger agent-select__trigger");
    for (const part of ["avatar", "label", "badge", "chevron"]) {
      expect(trigger().querySelector(`.agent-select__${part}`), part).not.toBeNull();
    }
  });

  it("marks its options as the browser tests of ui/src look for them", async () => {
    await open();
    const options = [
      ...document.querySelectorAll('.agent-select__option[data-agent-option][role="option"]'),
    ];
    expect(options.map((option) => option.getAttribute("value"))).toEqual([
      "",
      "main",
      "owl",
      "reviewer",
    ]);
    expect(options.map((option) => option.hasAttribute("data-selected"))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });

  it("reports a new choice only, and none that is disabled", async () => {
    await open();
    expect(row("main").getAttribute("aria-selected")).toBe("true");
    expect(row("main").textContent).toContain("Works in the garden");
    row("reviewer").click();
    row("main").click();
    await page.settle();
    expect(page.host.changed).not.toHaveBeenCalled();
    await open();
    row("owl").click();
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([["owl"]]);
    expect(page.host.select().isOpen()).toBe(false);
  });

  it("works with the keyboard and gives the focus back", async () => {
    trigger().focus();
    press("ArrowDown");
    await page.settle();
    expect(page.host.select().isOpen()).toBe(true);
    press("ArrowDown");
    press("Enter");
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([["owl"]]);
    expect(focused()).toBe(trigger());
    expect([page.host.opened, page.host.closed].map((call) => call.mock.calls.length)).toEqual([
      1, 1,
    ]);
  });

  it("keeps an agent that is gone, and says when nothing is chosen", async () => {
    page.host.value.set("retired");
    await page.settle();
    expect(name()).toBe("Agent: retired");
    expect(trigger().querySelector("openclaw-agent-identity-avatar")).not.toBeNull();
    page.host.options.set([agent("main")]);
    page.host.value.set(null);
    await page.settle();
    expect(name()).toBe("Agent: No agents yet");
    page.host.placeholder.set("Choose an agent");
    await page.settle();
    expect(name()).toBe("Agent: Choose an agent");
  });

  it("cannot open without agents, but while they are on their way", async () => {
    page.host.options.set([]);
    page.host.value.set(null);
    await page.settle();
    expect(trigger().disabled).toBe(true);
    page.host.loading.set(true);
    await page.settle();
    expect(trigger().disabled).toBe(false);
    page.host.loading.set(false);
    page.host.options.set([agent("main")]);
    page.host.disabled.set(true);
    await page.settle();
    expect(trigger().disabled).toBe(true);
    page.host.select().open();
    expect(page.host.select().isOpen()).toBe(false);
  });

  it("tells which agents are on screen, once for a list that opens", async () => {
    expect(page.host.shown.mock.calls).toEqual([[["main"]]]);
    page.host.shown.mockClear();
    await open();
    expect(page.host.shown).toHaveBeenCalledOnce();
    expect([...page.host.shown.mock.calls[0]![0]].toSorted()).toEqual(["main", "owl", "reviewer"]);
  });

  it("has a title above the list and a compact look", async () => {
    page.host.menuLabel.set("Agents");
    page.host.variant.set("compact");
    await page.settle();
    expect(page.root.querySelector(".agent-select--compact")).not.toBeNull();
    await open();
    expect(page.get("app-menu-heading").textContent.trim()).toBe("Agents");
    expect(name()).toBe("Agent: Main, Default");
  });
});
