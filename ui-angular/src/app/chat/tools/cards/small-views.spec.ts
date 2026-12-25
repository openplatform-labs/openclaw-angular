import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ProviderPresentation } from "@ui/components/provider-icon-data.ts";
import {
  beginModelCatalogRead,
  type ModelCatalogClient,
  publishModelCatalogResult,
} from "@ui/lib/model-catalog-cache.ts";
import { expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ChatActionCard } from "./action-card";
import { ChatBubbleActivity } from "./bubble-activity";
import { DiffStatChips } from "./diff-stat-chips";
import { SubagentDesktopAvatar, SubagentListName, SubagentModel } from "./subagent-badge";
import { mountCard, mountIn, query, textOf } from "./testing/mount-card";
import { flush } from "./testing/settle";
import { WorkGroupSummary } from "./work-group-summary";

const model = { label: "GPT-6.2 Astra", compactLabel: "6.2 Astra", provider: "openai" };

function mountModel(presentation?: ProviderPresentation) {
  const client: ModelCatalogClient = { request: vi.fn() };
  const gateway = { snapshot: { client }, subscribe: () => () => undefined };
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: { gateway } }],
  });
  if (presentation) {
    const providerPresentations = { [model.provider]: presentation };
    publishModelCatalogResult(
      beginModelCatalogRead(client, {}),
      {},
      {
        models: [],
        providerPresentations,
      },
    );
  }
  const { container } = mountIn(SubagentModel, {
    label: () => model.label,
    compactLabel: () => model.compactLabel,
    provider: () => model.provider,
  });
  flush();
  const spoken = query(container, ".sr-only")?.textContent;
  query(container, ".sr-only")?.remove();
  return { visible: container.textContent.trim(), spoken };
}

it("drops the family word beside the provider's own mark", () => {
  expect(mountModel()).toEqual({ visible: "6.2 Astra", spoken: "GPT-6.2 Astra" });
});

it("keeps the full name beside configured provider artwork", () => {
  const providerIcon = { source: "builtin", name: "server" } as const;
  expect(mountModel({ providerIcon }).visible).toBe("GPT-6.2 Astra");
});

it("keeps the end of a long subagent name and gives a session one colour", () => {
  const name = signal("Review the authentication flow 12");
  const { container } = mountIn(SubagentListName, { name });
  flush();
  expect(textOf(container, ".subagent-list-name__tail")).toBe("authentication flow 12");
  expect(container.textContent.trim()).toBe(name());
  name.set("Short");
  flush();
  expect(query(container, ".subagent-list-name")).toBeNull();
  expect(container.textContent.trim()).toBe("Short");

  const hue = (key: string) => {
    const { fixture } = mountIn(SubagentDesktopAvatar, { sessionKey: () => key });
    flush();
    return (fixture.nativeElement as HTMLElement).style.getPropertyValue("--subagent-hue");
  };
  expect(hue("agent:a")).toBe(hue("agent:a"));
  expect(hue("agent:a")).not.toBe(hue("agent:b"));
});

it.each(["tool_call", "dispatch_action"])("draws the icon of the plugin for %s", async (name) => {
  const onError = vi.fn();
  const card = { id: "a", name, args: { id: "mcp:fixture:meeting_status", args: {} } };
  const icon = { url: "blob:activity-icon", onError };
  const container = await mountCard(card, {
    expanded: false,
    pluginToolIcons: new Map([["meeting_status", icon]]),
  });
  const identity = query(container, ".chat-tool-msg-summary__icon");
  expect(identity?.getAttribute("aria-label")).toBe("meeting_status");
  expect(identity?.getAttribute("title")).toBe("meeting_status");
  const mask = query(identity, ".chat-tool-activity-icon");
  expect(mask?.style.maskImage).toBe('url("blob:activity-icon")');
  expect(mask?.getAttribute("aria-hidden")).toBe("true");
  expect(query(identity, "svg")).toBeNull();
  mask?.querySelector("img")?.dispatchEvent(new Event("error"));
  expect(onError).toHaveBeenCalledOnce();
  await mountCard(card, { expanded: false, pluginToolIcons: new Map() }, container);
  expect(query(container, ".chat-tool-activity-icon")).toBeNull();
  expect(query(container, ".chat-tool-msg-summary__icon svg")).not.toBeNull();
});

it("says how long finished work took and tells the thread to open it", () => {
  const onToggle = vi.fn();
  const item = signal({ key: "work", durationMs: 125_000 as number | null });
  const options = signal({ expanded: false, onToggle });
  const { container } = mountIn(WorkGroupSummary, { item, options });
  flush();
  const summary = query(container, ".chat-activity-group__summary");
  expect(summary?.textContent.trim()).toBe("Worked for 2m 5s");
  expect(summary?.getAttribute("aria-expanded")).toBe("false");
  expect(query(container, ".chat-group--work")?.dataset["chatRowKey"]).toBe("work");
  summary?.click();
  expect(onToggle).toHaveBeenCalledOnce();
  item.set({ key: "work", durationMs: null });
  options.set({ expanded: true, onToggle });
  flush();
  expect(summary?.textContent.trim()).toBe("Worked");
  expect(summary?.getAttribute("aria-expanded")).toBe("true");
});

it("opens the activity of a bubble for a search result, and leaves it to the person", () => {
  const open = signal(false);
  const { container } = mountIn(ChatBubbleActivity, { label: () => "Voice transcript", open });
  flush();
  const details = query(container, "details") as HTMLDetailsElement;
  expect(query(details, "summary")?.getAttribute("aria-label")).toBe("Voice transcript");
  expect(details.open).toBe(false);
  open.set(true);
  flush();
  expect(details.open).toBe(true);
  details.open = false;
  flush();
  expect(details.open).toBe(false);
});

it("names a request after its heading", () => {
  const { container } = mountIn(ChatActionCard, {
    icon: () => "shieldQuestion",
    heading: () => "Screen recording is off",
    subtitle: () => "Example Mac",
  });
  flush();
  const section = query(container, "section");
  expect(section?.getAttribute("aria-label")).toBe("Screen recording is off");
  expect(textOf(container, ".chat-permission-card__subtitle")).toBe("Example Mac");
});

it("shows what a change adds and removes", () => {
  const { container } = mountIn(DiffStatChips, { stat: () => ({ added: 3, removed: 0 }) });
  flush();
  expect(textOf(container, ".chat-diffstat__add")).toBe("+3");
  expect(textOf(container, ".chat-diffstat__del")).toBe("-0");
});
