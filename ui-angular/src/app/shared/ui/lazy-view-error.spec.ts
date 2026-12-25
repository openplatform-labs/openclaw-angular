import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { configErrorText, ErrorDetails } from "./error-details";
import {
  AgentStartupState,
  type LazyElementState,
  LazyElementStateView,
  LazyViewError,
  PanelErrorState,
} from "./lazy-view-error";

@Component({
  imports: [AgentStartupState, ErrorDetails, LazyElementStateView, LazyViewError, PanelErrorState],
  template: `
    <app-lazy-view-error
      [error]="error()"
      [stale]="stale()"
      [busy]="busy()"
      [closable]="closable()"
      [subtitle]="subtitle()"
      (retry)="calls.push('retry')"
      (dismiss)="calls.push('close')"
    />
    <app-panel-error-state class="plain" heading="Not found" subtitle="Reconnect." role="status" />
    <app-error-details class="own" label="Log" [error]="diagnostic()">
      <button detailsAction type="button">Copy</button>
    </app-error-details>
    <app-lazy-element-state
      [state]="state()"
      (retry)="calls.push('element retry')"
      (dismiss)="calls.push('element close')"
    />
    <app-agent-startup-state />
  `,
})
class Host {
  readonly error = signal<unknown>(new Error("Synthetic module load failure"));
  readonly stale = signal(false);
  readonly busy = signal(false);
  readonly closable = signal(false);
  readonly subtitle = signal<string | undefined>(undefined);
  readonly diagnostic = signal<unknown>("OPENAI_API_KEY=sk-1234567890abcdef");
  readonly state = signal<LazyElementState>({ status: "loading", element: { label: "Board" } });
  readonly calls: string[] = [];
  readonly view = viewChild.required(LazyViewError);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  onTestFinished(() => fixture.destroy());
  TestBed.tick();
  return {
    host: fixture.componentInstance,
    find: <T extends HTMLElement>(selector: string) => element.querySelector<T>(selector),
    buttons: (selector: string) => [
      ...element.querySelectorAll<HTMLButtonElement>(`${selector} .actions button`),
    ],
  };
}

const names = (buttons: readonly HTMLElement[]) =>
  buttons.map((button) => button.textContent.trim());

describe("lazy view error", () => {
  it("names what failed, tries again and hides the reason behind a button", () => {
    const { host, find, buttons } = mount();
    const view = find("app-lazy-view-error");
    const alert = view?.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Couldn’t load this panel.");
    expect(alert?.textContent).toContain("Try again.");
    expect(view?.querySelector("code")?.textContent).toContain("Synthetic module load failure");
    expect(view?.querySelector("details")?.open).toBe(false);
    const [retry] = buttons("app-lazy-view-error");
    const description = retry?.getAttribute("aria-describedby");
    expect(find(`#${description}`)?.textContent).toBe("Try again.");
    host.view().focusRetry();
    expect(document.activeElement).toBe(retry);
    retry?.click();
    expect(host.calls).toEqual(["retry"]);

    host.busy.set(true);
    TestBed.tick();
    retry?.click();
    expect(host.calls).toEqual(["retry"]);
    expect(document.activeElement).toBe(retry);
  });

  it("offers a reload when the page is older than the gateway, and closing first", () => {
    const { host, find, buttons } = mount();
    host.stale.set(true);
    host.closable.set(true);
    host.subtitle.set("The terminal");
    TestBed.tick();
    expect(find("app-lazy-view-error")?.textContent).toContain("This view could not load");
    expect(find("app-lazy-view-error")?.textContent).toContain("The terminal");
    expect(names(buttons("app-lazy-view-error"))).toEqual(["Close", "Reload"]);
    for (const button of buttons("app-lazy-view-error")) button.click();
    expect(host.calls).toEqual(["close", "retry"]);
  });

  it("can be a status without details and buttons", () => {
    const { find } = mount();
    const plain = find(".plain");
    expect(plain?.getAttribute("role")).toBe("status");
    expect(plain?.querySelector("details, button")).toBeNull();
  });
});

describe("error details", () => {
  it("removes secrets and closes again for another text", () => {
    const { host, find } = mount();
    const details = find<HTMLDetailsElement>(".own details");
    expect(details?.querySelector("summary")?.textContent.trim()).toBe("Show details");
    expect(details?.textContent).not.toContain("sk-1234567890abcdef");
    expect(details?.querySelector("code")?.getAttribute("aria-label")).toBe("Log");
    expect(details?.querySelector("button")?.textContent).toBe("Copy");
    details!.open = true;
    host.diagnostic.set("Another diagnostic");
    TestBed.tick();
    expect(find<HTMLDetailsElement>(".own details")?.open).toBe(false);
    expect(find(".own code")?.textContent).toBe("Another diagnostic");
    host.diagnostic.set(undefined);
    TestBed.tick();
    expect(find(".own details")).toBeNull();
  });

  it("writes a message of the configuration", () => {
    expect(configErrorText(null)).toBe("");
    expect(configErrorText("The port must be a number.")).toBe("The port must be a number.");
  });
});

describe("lazy elements", () => {
  it("shows that the code loads, then why it did not", () => {
    const { host, find, buttons } = mount();
    expect(find('app-lazy-element-state [role="status"]')).not.toBeNull();
    host.state.set({
      status: "error",
      element: { label: "Board" },
      error: new Error("Offline"),
      stale: false,
    });
    TestBed.tick();
    expect(find('app-lazy-element-state [role="alert"]')?.textContent).toContain("Board");
    expect(names(buttons("app-lazy-element-state"))).toEqual(["Close", "Retry"]);
    for (const button of buttons("app-lazy-element-state")) button.click();
    expect(host.calls).toEqual(["element close", "element retry"]);
  });

  it("announces an agent that starts", () => {
    const { find } = mount();
    expect(find("app-agent-startup-state")?.getAttribute("role")).toBe("status");
    expect(find("app-agent-startup-state")?.textContent).toContain("Starting up");
    expect(find("app-agent-startup-state app-spinner")?.getAttribute("aria-hidden")).toBe("true");
  });
});
