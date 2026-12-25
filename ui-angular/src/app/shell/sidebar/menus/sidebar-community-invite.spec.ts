import { TestBed } from "@angular/core/testing";
import { COMMUNITY_INVITE_KEY } from "@ui/components/community-invite-state.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SidebarCommunityInvite } from "./sidebar-community-invite";

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});

beforeEach(() => vi.stubGlobal("localStorage", createStorageMock()));

async function render(dismissed = vi.fn()) {
  const theme = { resolvedMode: "light", subscribe: () => () => undefined };
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: { theme } }],
  });
  const fixture = TestBed.createComponent(SidebarCommunityInvite);
  fixture.componentRef.setInput("dismissed", dismissed);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, dismissed };
}

describe("the invitation to the community", () => {
  it("has a safe link and the picture of the colour mode, and goes for good", async () => {
    const { root, fixture, dismissed } = await render();
    expect(root.querySelector(".invite__title")?.textContent).toBe("Pull up a chair.");
    const link = root.querySelector<HTMLAnchorElement>(".invite__cta")!;
    expect(link.textContent?.trim()).toBe("Join Discord");
    expect(link.href).toBe("https://openclaw.ai/discord?from=openclaw-app-community");
    expect(link.target).toBe("_blank");
    expect(link.rel.split(/\s+/u)).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
    expect(root.querySelector(".invite__art")?.getAttribute("src")).toContain(
      "community-invite-light.webp",
    );
    root.querySelector<HTMLButtonElement>(".invite__close")!.click();
    await fixture.whenStable();
    expect(root.querySelector(".community-invite-card")).toBeNull();
    expect(dismissed).toHaveBeenCalledOnce();
    fixture.destroy();
    TestBed.resetTestingModule();
    const again = await render();
    expect(again.root.querySelector(".community-invite-card")).toBeNull();
  });

  it("follows a dismissal in another tab", async () => {
    const { root, fixture } = await render();
    localStorage.setItem(COMMUNITY_INVITE_KEY, "{}");
    window.dispatchEvent(new StorageEvent("storage", { key: COMMUNITY_INVITE_KEY }));
    await fixture.whenStable();
    expect(root.querySelector(".community-invite-card")).toBeNull();
  });
});
