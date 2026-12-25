import { Component, signal } from "@angular/core";
import { i18n } from "@ui/i18n/lib/translate.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { renderPage } from "../floating/testing/fixture";
import { serveAvatarPictures } from "./testing/avatar-pictures";
import { ViewerAvatar, type FacepileUser } from "./viewer-avatar";

@Component({
  imports: [ViewerAvatar],
  template: `
    <openclaw-viewer-avatar [user]="user()" [markAsViewer]="mark()" [decorative]="decorative()" />
  `,
})
class Host {
  readonly user = signal<FacepileUser>({ id: "ada", name: "Ada Lovelace", watchedSessions: [] });
  readonly mark = signal(false);
  readonly decorative = signal(false);
}

async function render() {
  const page = await renderPage(Host);
  const avatar = page.get("openclaw-viewer-avatar");
  return {
    ...page,
    avatar,
    initials: () => avatar.querySelector(".viewer-avatar__initials")!.textContent,
    image: () => avatar.querySelector("img"),
  };
}

describe("ViewerAvatar", () => {
  it("shows initials in a colour that belongs to the id", async () => {
    const { avatar, host, initials, settle } = await render();
    expect(initials()).toBe("AL");
    expect([avatar.getAttribute("role"), avatar.getAttribute("aria-label")]).toEqual([
      "img",
      "Ada Lovelace",
    ]);
    const color = avatar.style.getPropertyValue("--viewer-avatar-color");
    expect(color).toMatch(/^hsl\(\d+ 48% 42%\)$/u);
    host.user.update((user) => ({ ...user, name: "Ada King" }));
    await settle();
    expect(initials()).toBe("AK");
    expect(avatar.style.getPropertyValue("--viewer-avatar-color")).toBe(color);
  });

  it("marks a viewer, and is silent beside a name", async () => {
    const { avatar, host, settle } = await render();
    expect(avatar.dataset["viewerId"]).toBeUndefined();
    host.mark.set(true);
    host.decorative.set(true);
    await settle();
    expect(avatar.dataset["viewerId"]).toBe("ada");
    expect(avatar.getAttribute("aria-hidden")).toBe("true");
    expect([avatar.getAttribute("role"), avatar.getAttribute("aria-label")]).toEqual([null, null]);
  });

  it("keeps a loaded picture through a change of the name", async () => {
    serveAvatarPictures();
    const { avatar, host, image, settle } = await render();
    host.user.update((user) => ({ ...user, avatarUrl: "/api/users/profile-ada/avatar?v=1" }));
    await vi.waitFor(() => expect(image()?.getAttribute("src")).toBe("blob:picture-1"));
    const element = image()!;
    element.dispatchEvent(new Event("load"));
    host.user.update((user) => ({ ...user, name: "Countess of Lovelace" }));
    await settle();
    expect(image()).toBe(element);
    expect(avatar.dataset["avatarState"]).toBe("loaded");
    host.user.update((user) => ({ ...user, avatarUrl: "/api/users/profile-ada/avatar?v=2" }));
    await settle();
    expect(image()).toBe(element);
    await vi.waitFor(() => expect(image()?.getAttribute("src")).toBe("blob:picture-2"));
  });

  it("names the shared owner in the language of the interface, with the same initials", async () => {
    const { avatar, host, initials, settle } = await render();
    host.user.set({ id: "gateway-owner", name: "Saved owner name", watchedSessions: [] });
    await settle();
    expect(avatar.getAttribute("aria-label")).toBe("Saved owner name · Shared owner");
    const locale = i18n.getLocale();
    onTestFinished(async () => void (await i18n.setLocale(locale)));
    i18n.registerTranslation("pt-BR", {
      presence: {
        sharedOwner: { name: "Dono compartilhado", named: "{name} · Dono compartilhado" },
      },
    });
    await i18n.setLocale("pt-BR");
    await settle();
    expect(avatar.getAttribute("aria-label")).toBe("Saved owner name · Dono compartilhado");
    expect(initials()).toBe("SO");
  });
});
