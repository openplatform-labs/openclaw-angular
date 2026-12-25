import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { adoptBootComposer, retireBootComposer } from "@ui/app/boot-composer.ts";
import { ConnectingSplash, LoadingSkeleton, LoadingState } from "./loading-state";

@Component({
  imports: [ConnectingSplash, LoadingSkeleton, LoadingState],
  template: `
    <app-loading-state class="page" />
    <app-loading-state class="partial" messagesOnly />
    <app-loading-skeleton class="own"><p>Own content</p></app-loading-skeleton>
    <app-connecting-splash [status]="status()" [hasContent]="failed()">
      <nav splashSidebar>Sidebar</nav>
      <p class="failure">No gateway</p>
    </app-connecting-splash>
    @if (composer()) {
      <app-loading-skeleton class="draft" composer />
    }
  `,
})
class Host {
  readonly status = signal<string | undefined>(undefined);
  readonly failed = signal(false);
  readonly composer = signal(false);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  onTestFinished(() => fixture.destroy());
  TestBed.tick();
  return {
    host: fixture.componentInstance,
    find: (selector: string) => host.querySelector<HTMLElement>(selector),
    all: (selector: string) => [...host.querySelectorAll<HTMLElement>(selector)],
  };
}

describe("loading states", () => {
  it("announces loading once and hides every skeleton", () => {
    const { find, all } = mount();
    const page = find(".page");
    expect(page?.getAttribute("role")).toBe("status");
    expect(page?.getAttribute("aria-label")).toBe("Loading…");
    expect(page?.hasAttribute("aria-busy")).toBe(false);
    expect(find(".partial")?.getAttribute("aria-busy")).toBe("true");
    const skeletons = all(".skeleton");
    expect(skeletons.length).toBeGreaterThan(0);
    for (const skeleton of skeletons) {
      expect(skeleton.closest("[aria-hidden='true']")).not.toBeNull();
    }
    expect(find(".partial .composer")).toBeNull();
    expect(find(".own .message")).toBeNull();
    expect(find(".own p")?.textContent).toBe("Own content");
  });

  it("says what the connection waits for, or shows why it failed", () => {
    const { host, find } = mount();
    const splash = find("app-connecting-splash");
    expect(splash?.getAttribute("aria-label")).toBe("Loading…");
    expect(find(".sidebar nav")).not.toBeNull();
    expect(find(".failure")).toBeNull();
    host.status.set("Connecting");
    TestBed.tick();
    expect(splash?.getAttribute("aria-label")).toBe("Connecting");
    expect(find(".status")?.textContent).toBe("Connecting");
    host.failed.set(true);
    TestBed.tick();
    expect(find(".failure")?.textContent).toBe("No gateway");
    expect(find(".status")).toBeNull();
  });

  function typedBeforeTheStart(): HTMLTextAreaElement {
    const draft = document.createElement("textarea");
    draft.id = "openclaw-boot-composer";
    draft.value = "Hello";
    draft.setAttribute("data-focused", "");
    document.body.append(draft);
    document.documentElement.setAttribute("data-openclaw-boot-chat", "");
    onTestFinished(() => {
      retireBootComposer();
      draft.remove();
      document.documentElement.removeAttribute("data-openclaw-boot-chat");
    });
    adoptBootComposer(true);
    return draft;
  }

  it("goes on with the message that was typed before the app started", () => {
    const { host, find } = mount();
    const draft = typedBeforeTheStart();
    host.composer.set(true);
    TestBed.tick();
    TestBed.tick();
    const box = find(".draft .composer");
    expect(box?.firstElementChild).toBe(draft);
    expect(box?.hasAttribute("aria-hidden")).toBe(false);
    expect(box?.classList.contains("skeleton")).toBe(false);
    expect(document.activeElement).toBe(draft);
  });

  it("focuses that message as soon as the page around it is shown", () => {
    const { host } = mount();
    const draft = typedBeforeTheStart();
    // What a browser does while the page is hidden.
    vi.spyOn(draft, "focus").mockImplementationOnce(() => undefined);
    host.composer.set(true);
    TestBed.tick();
    TestBed.tick();
    expect(document.activeElement).toBe(draft);
  });
});
