import { Component, DestroyRef, ElementRef, inject, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { registerMcpAppUnmountTarget } from "@ui/components/mcp-app-unmount.ts";
import { expect, it, vi } from "vitest";
import { createMcpAppRetirement } from "./mcp-app-retirement";

const app = {
  pending: createDeferred(),
  teardown: vi.fn((_connected: boolean) => app.pending.promise),
  restart: vi.fn(),
  shown: [] as string[],
  gone: [] as string[],
};

@Component({ selector: "test-app", template: "{{ name() }}" })
class App {
  readonly name = input.required<string>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const release = registerMcpAppUnmountTarget(
      Object.assign(element, {
        teardown: () => app.teardown(element.isConnected),
        restartAfterTeardown: app.restart,
      }),
    );
    inject(DestroyRef).onDestroy(() => {
      release();
      app.gone.push(this.name());
    });
  }

  ngOnInit(): void {
    app.shown.push(this.name());
  }
}

@Component({
  imports: [App],
  template: `
    @for (content of [content()]; track content.identity) {
      <test-app [name]="content.identity" />
    }
  `,
})
class Page {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly identity = signal("initial");
  protected readonly content = createMcpAppRetirement(this.identity, () => [this.host]);
}

it.each(["latest", "initial"])(
  "keeps the app until it has saved its state, then shows %s",
  async (next) => {
    Object.assign(app, { pending: createDeferred(), shown: [], gone: [] });
    app.teardown.mockClear();
    app.restart.mockClear();
    const fixture = TestBed.createComponent(Page);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    app.shown = app.shown.filter(Boolean);
    app.gone = app.gone.filter(Boolean);
    const element = () => (fixture.nativeElement as HTMLElement).querySelector("test-app")!;
    const original = element();
    const page = fixture.componentInstance;

    page.identity.set("intermediate");
    await fixture.whenStable();
    page.identity.set(next);
    await fixture.whenStable();
    expect(element()).toBe(original);
    expect(app.shown).toEqual(["initial"]);
    expect(app.teardown).toHaveBeenCalledExactlyOnceWith(true);
    expect(app.restart).not.toHaveBeenCalled();

    app.pending.resolve();
    const back = next === "initial";
    await vi.waitFor(() => {
      expect(element().textContent).toBe(next);
      expect(app.restart).toHaveBeenCalledTimes(back ? 1 : 0);
    });
    expect(element() === original).toBe(back);
    expect(app.shown).toEqual(back ? ["initial"] : ["initial", "latest"]);
    expect(app.gone).toEqual(back ? [] : ["initial"]);
    fixture.destroy();
    expect(app.gone).toEqual(app.shown);
  },
);
