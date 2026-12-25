import { TestBed } from "@angular/core/testing";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import type { FirstConnectionView } from "../frame/connection-view";
import { FirstConnection } from "./first-connection.component";
import { RouteNotFound } from "./route-not-found.component";

describe("FirstConnection", () => {
  const connecting: FirstConnectionView = {
    state: "connecting",
    busy: true,
    canRetry: false,
    title: "Connecting to OpenClaw",
    description: "Your workspace opens as soon as the Gateway answers.",
  };

  function render() {
    // jsdom draws no canvas, and the mascot is decoration.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const fixture = TestBed.createComponent(FirstConnection);
    const element: HTMLElement = fixture.nativeElement;
    const retry = vi.fn();
    const reload = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentInstance.reload.subscribe(reload);
    const show = (connection: FirstConnectionView) => {
      fixture.componentRef.setInput("connection", connection);
      fixture.detectChanges();
    };
    show(connecting);
    return {
      element,
      retry,
      reload,
      show,
      mood: () => element.querySelector("openclaw-mascot")?.getAttribute("mood"),
      button: () => element.querySelector("button"),
    };
  }

  afterEach(() => vi.restoreAllMocks());

  it("names itself, announces the state, and offers nothing while it tries by itself", () => {
    const { button, element, mood } = render();
    const section = element.querySelector("section")!;
    const heading = document.getElementById(section.getAttribute("aria-labelledby")!);
    expect(heading ?? element.querySelector("h1")).toHaveProperty(
      "textContent",
      "Connecting to OpenClaw",
    );
    expect(element.querySelector('[role="status"]')?.textContent).toBe(connecting.description);
    expect(button()).toBeNull();
    expect(mood()).toBe("working");
  });

  it("offers to try again, or to load the new version", () => {
    const { button, mood, reload, retry, show } = render();
    show({ ...connecting, state: "offline", busy: false, canRetry: true });
    expect(mood()).toBe("sad");
    expect(button()?.textContent?.trim()).toBe("Try again");
    button()?.click();
    expect(retry).toHaveBeenCalledOnce();
    show({ ...connecting, state: "reload", busy: false });
    expect(button()?.textContent?.trim()).toBe("Reload");
    button()?.click();
    expect(reload).toHaveBeenCalledOnce();
    expect(retry).toHaveBeenCalledOnce();
    show({ ...connecting, state: "paused", busy: false });
    expect(button()).toBeNull();
    expect(mood()).toBe("sleepy");
  });
});

it("leads from an unknown address to Chat, inside the application", () => {
  TestBed.configureTestingModule({
    providers: [{ provide: CONTROL_UI_BASE_PATH, useValue: "/ui" }],
  });
  const fixture = TestBed.createComponent(RouteNotFound);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  expect(element.querySelector('[role="alert"]')?.textContent).toContain("Page not found");
  const link = element.querySelector("a")!;
  expect(link.getAttribute("href")).toBe("/ui/chat");
  // openAppLink() of the shell takes these links, so that the page does not load again.
  expect(link.hasAttribute("data-app-route")).toBe(true);
});
