import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ChannelAvatar } from "./channel-avatar";
import { ChannelIcon, fallbackGradient, monogram } from "./channel-icon";

@Component({
  imports: [ChannelAvatar, ChannelIcon],
  template: `
    <app-channel-icon channelId="google-chat" label="Google Chat" [pictureUrl]="picture()" />
    <app-channel-avatar [routeUrl]="route()" [authReady]="ready()">
      <button type="button">Room</button>
    </app-channel-avatar>
  `,
})
class Host {
  readonly picture = signal<string | undefined>(undefined);
  readonly route = signal<string | null>("/channel-avatar/room");
  readonly ready = signal(false);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const element = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host: fixture.componentInstance,
    find: <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector),
  };
}

describe("channel icon", () => {
  it.each([
    ["Telegram", "TE"],
    ["Google Chat", "GC"],
    ["  Nextcloud   Talk app ", "NT"],
    ["👩‍🚀 crew", "👩‍🚀C"],
    ["", ""],
  ])("writes %s as %s", (name, initials) => {
    expect(monogram(name)).toBe(initials);
  });

  it("always gives a channel the same colours", () => {
    expect(fallbackGradient("slack")).toEqual(fallbackGradient("slack"));
    expect(fallbackGradient("")).toEqual(["#f59e0b", "#ea580c"]);
    // The code point 97 modulo the ten pairs.
    expect(fallbackGradient("a")).toEqual(["#818cf8", "#4338ca"]);
  });

  it("shows a picture, and the initials when it cannot be shown", () => {
    const { host, find } = mount();
    const icon = find("app-channel-icon");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.textContent.trim()).toBe("GC");
    host.picture.set("/icon.png");
    TestBed.tick();
    const image = find("app-channel-icon img");
    expect(image?.getAttribute("src")).toBe("/icon.png");
    expect(icon?.textContent.trim()).toBe("");
    image?.dispatchEvent(new Event("error"));
    TestBed.tick();
    expect(find("app-channel-icon img")).toBeNull();
    expect(icon?.textContent.trim()).toBe("GC");
    host.picture.set("/other.png");
    TestBed.tick();
    expect(find("app-channel-icon img")?.getAttribute("src")).toBe("/other.png");
  });
});

describe("channel avatar", () => {
  it("keeps its content mounted through loading, a picture and a failed picture", async () => {
    vi.useFakeTimers();
    const response = Promise.withResolvers<Response>();
    const request = vi.spyOn(globalThis, "fetch").mockReturnValue(response.promise);
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:channel-face");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    onTestFinished(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });
    const { fixture, host, find } = mount();
    const content = find("app-channel-avatar button");
    expect(request).not.toHaveBeenCalled();
    host.ready.set(true);
    TestBed.tick();
    expect(request).toHaveBeenCalledOnce();
    expect(find("app-channel-avatar img")).toBeNull();
    response.resolve(new Response(new Blob(["face"], { type: "image/png" })));
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    const image = find("app-channel-avatar img");
    expect(image?.getAttribute("src")).toBe("blob:channel-face");
    expect(content?.parentElement?.style.display).toBe("none");

    image?.dispatchEvent(new Event("error"));
    TestBed.tick();
    expect(find("app-channel-avatar button")).toBe(content);
    expect(content?.parentElement?.style.display).toBe("contents");
    expect(find("app-channel-avatar img")).toBeNull();
    fixture.destroy();
    await vi.runOnlyPendingTimersAsync();
    expect(revoke).toHaveBeenCalledWith("blob:channel-face");
  });
});
