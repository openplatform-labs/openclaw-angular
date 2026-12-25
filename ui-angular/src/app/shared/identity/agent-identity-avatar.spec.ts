import { Component, signal } from "@angular/core";
import { SYSTEM_AGENT_ID } from "@openclaw-src/system-agent/agent-id.ts";
import { describe, expect, it, vi } from "vitest";
import { renderPage } from "../floating/testing/fixture";
import { AgentIdentityAvatar, type AgentIdentity } from "./agent-identity-avatar";
import { png, serveAvatarPictures } from "./testing/avatar-pictures";

@Component({
  imports: [AgentIdentityAvatar],
  template: `
    <openclaw-agent-identity-avatar
      [agent]="agent()"
      [cachedOnly]="cachedOnly()"
      (imageError)="failed()"
    />
  `,
})
class Host {
  readonly agent = signal<AgentIdentity>({ id: "main" });
  readonly cachedOnly = signal(false);
  readonly failed = vi.fn();
}

async function render(agent: AgentIdentity) {
  const page = await renderPage(Host);
  const show = async (next: AgentIdentity) => {
    page.host.agent.set(next);
    await page.settle();
  };
  await show(agent);
  const avatar = page.root.querySelector<HTMLElement>("openclaw-agent-identity-avatar")!;
  return {
    ...page,
    show,
    avatar,
    state: () => avatar.dataset["avatarState"],
    image: () => avatar.querySelector("img"),
    src: () => avatar.querySelector("img")?.getAttribute("src"),
  };
}

describe("AgentIdentityAvatar", () => {
  it("draws the same face for an id every time, and names the avatar only when it has a name", async () => {
    const { avatar, show } = await render({ id: "gardener" });
    const face = avatar.querySelector("svg")!.innerHTML;
    expect(face.length).toBeGreaterThan(0);
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    expect(avatar.getAttribute("role")).toBeNull();
    await show({ id: "baker", name: "Baker" });
    expect(avatar.querySelector("svg")!.innerHTML).not.toBe(face);
    expect([avatar.getAttribute("role"), avatar.getAttribute("aria-label")]).toEqual([
      "img",
      "Baker",
    ]);
    expect(avatar.getAttribute("aria-hidden")).toBeNull();
    await show({ id: "gardener" });
    expect(avatar.querySelector("svg")!.innerHTML).toBe(face);
  });

  it("prefers an emoji to the face", async () => {
    const { avatar, state } = await render({ id: "main", textAvatar: "👩‍🔬" });
    expect(avatar.querySelector<HTMLElement>(".identity-avatar__text")!.dataset["avatar"]).toBe(
      "👩‍🔬",
    );
    expect(avatar.querySelector("svg")).toBeNull();
    expect(state()).toBe("none");
  });

  it("keeps the place empty until the picture is here, and the element while its address changes", async () => {
    const first = Promise.withResolvers<Response>();
    const { fetchPicture, revoke, changeToken } = serveAvatarPictures(async (url) =>
      url.endsWith("one") ? first.promise : png(),
    );
    const { avatar, image, show, src, state } = await render({ id: "main", avatar: "/avatar/one" });
    const element = image()!;
    expect(state()).toBe("pending");
    expect(avatar.classList.contains("is-pending")).toBe(true);
    expect(element.getAttribute("src")).toBeNull();
    first.resolve(png());
    await vi.waitFor(() => expect(src()).toBe("blob:picture-1"));
    expect(state()).toBe("loaded");
    expect(element.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(fetchPicture).toHaveBeenCalledExactlyOnceWith(
      "https://gateway.example.test/avatar/one",
      expect.objectContaining({ headers: { Authorization: "Bearer avatar-token" } }),
    );
    await show({ id: "main", avatar: "/avatar/two" });
    await vi.waitFor(() => expect(src()).toBe("blob:picture-2"));
    changeToken("new-token");
    await vi.waitFor(() => expect(src()).toBe("blob:picture-3"));
    expect(revoke).toHaveBeenCalledWith("blob:picture-2");
    expect(image()).toBe(element);
  });

  it("falls back to the face when the picture fails, and tries another one", async () => {
    serveAvatarPictures(async (url) =>
      url.endsWith("broken") ? new Response(null, { status: 404 }) : png(),
    );
    const { avatar, host, image, show, src, state } = await render({
      id: "main",
      avatar: "/avatar/broken",
    });
    await vi.waitFor(() => expect(state()).toBe("failed"));
    expect(avatar.classList.contains("is-fallback")).toBe(true);
    await show({ id: "main", avatar: "/avatar/good" });
    await vi.waitFor(() => expect(src()).toMatch(/^blob:/u));
    expect(avatar.classList.contains("is-fallback")).toBe(false);
    image()!.dispatchEvent(new Event("error"));
    await vi.waitFor(() => expect(state()).toBe("failed"));
    expect(host.failed).toHaveBeenCalledOnce();
  });

  it("ignores a picture that arrives after another one was asked for", async () => {
    const late = Promise.withResolvers<Response>();
    serveAvatarPictures(async (url) => (url.endsWith("late") ? late.promise : png()));
    const { show, src } = await render({ id: "main", avatar: "/avatar/late" });
    await show({ id: "main", avatar: "/avatar/next" });
    await vi.waitFor(() => expect(src()).toBe("blob:picture-1"));
    late.resolve(png());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(src()).toBe("blob:picture-1");
  });

  it("shows a ready image at once, and reads nothing where only cached pictures are allowed", async () => {
    const { fetchPicture } = serveAvatarPictures();
    const { host, image, show, src, state } = await render({
      id: "main",
      avatar: "data:image/png;base64,iVBORw0KGgo=",
    });
    expect([state(), src()]).toEqual(["loaded", "data:image/png;base64,iVBORw0KGgo="]);
    host.cachedOnly.set(true);
    await show({ id: "main", avatar: "/avatar/unread" });
    expect(image()).toBeNull();
    expect(state()).toBe("none");
    expect(fetchPicture).not.toHaveBeenCalled();
  });

  it("waits while the caller looks the agent up", async () => {
    const { avatar, image, state } = await render({ id: "main", avatar: "/a", pending: true });
    expect(state()).toBe("pending");
    expect(avatar.classList.contains("is-pending")).toBe(true);
    expect(image()).toBeNull();
  });

  it("shows the icon of the theme for OpenClaw's own agent", async () => {
    const { avatar, src, state } = await render({ id: SYSTEM_AGENT_ID, avatar: "/avatar/other" });
    expect(src()).toContain("favicon.svg");
    expect(avatar.querySelector(".identity-avatar__fallback")).toBeNull();
    expect(state()).toBeUndefined();
  });
});
