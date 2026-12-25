import { Component, signal } from "@angular/core";
import type { AgentIdentityResult } from "@ui/api/types.ts";
import { expect, it, vi } from "vitest";
import { renderPage } from "../floating/testing/fixture";
import { AgentAvatar } from "./agent-avatar";
import type { AgentSelectOption } from "./agent-select";
import { serveAvatarPictures } from "./testing/avatar-pictures";

@Component({
  imports: [AgentAvatar],
  template: `<openclaw-agent-avatar [option]="option()" [identity]="identity()" />`,
})
class Host {
  readonly option = signal<AgentSelectOption>({ value: "", label: "All agents", icon: "users" });
  readonly identity = signal<AgentIdentityResult | null>(null);
}

it("shows the icon of a choice, the emoji of an agent, or the picture that its identity adds", async () => {
  serveAvatarPictures();
  const page = await renderPage(Host);
  const avatar = () => page.get("openclaw-agent-identity-avatar");
  expect(page.root.querySelector(".agent-select__avatar--icon svg")).not.toBeNull();
  expect(page.root.querySelector("openclaw-agent-identity-avatar")).toBeNull();
  const agent = { id: "owl", identity: { emoji: "🦉" } };
  page.host.option.set({ value: "owl", label: "Owl", agent });
  await page.settle();
  expect(page.get(".identity-avatar__text").dataset["avatar"]).toBe("🦉");
  const element = avatar();
  page.host.identity.set({ agentId: "owl", name: "Owl", avatar: "/avatar/owl" });
  await vi.waitFor(() =>
    expect(avatar().querySelector("img")?.getAttribute("src")).toMatch(/^blob:/u),
  );
  // Another picture of the same agent is no reason to build the avatar anew.
  expect(avatar()).toBe(element);
});
