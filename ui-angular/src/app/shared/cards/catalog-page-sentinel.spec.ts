import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { CatalogPageSentinel } from "./catalog-page-sentinel";

class Observer {
  static readonly all: Observer[] = [];
  readonly targets = new Set<Element>();

  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit = {},
  ) {
    Observer.all.push(this);
  }

  observe(target: Element): void {
    this.targets.add(target);
  }

  unobserve(target: Element): void {
    this.targets.delete(target);
  }

  disconnect(): void {
    this.targets.clear();
  }

  report(isIntersecting: boolean): void {
    const entries = [...this.targets].map((target) => ({ target, isIntersecting }));
    // SAFETY: only these members are read.
    this.callback(
      entries as unknown as IntersectionObserverEntry[],
      this as unknown as IntersectionObserver,
    );
  }
}

@Component({
  imports: [CatalogPageSentinel],
  template: `
    <div class="content" [style]="'--catalog-row-columns:' + columns()">
      <app-catalog-page-sentinel
        [page]="page()"
        [initialCount]="count()"
        (loadMore)="asked.push(page())"
      />
    </div>
  `,
})
class Host {
  readonly columns = input("1");
  readonly count = input<number>();
  readonly page = signal("first");
  readonly asked: string[] = [];
}

const watching = () => Observer.all.filter((observer) => observer.targets.size > 0);

async function render(inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(Host);
  Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  return { fixture, host: fixture.componentInstance };
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", Observer));
afterEach(() => {
  TestBed.resetTestingModule();
  Observer.all.length = 0;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("asks once for each page, ahead of the end of the scrolling list", async () => {
  const { fixture, host } = await render();
  const [observer] = watching();
  expect(observer?.options.root).toBe(document.querySelector(".content"));
  expect(observer?.options.rootMargin).toBe("0px 0px 320px");
  observer!.report(false);
  expect(host.asked).toEqual([]);
  observer!.report(true);
  observer!.report(true);
  expect(host.asked).toEqual(["first"]);
  host.page.set("second");
  await fixture.whenStable();
  expect(watching()).toHaveLength(1);
  watching()[0]!.report(true);
  expect(host.asked).toEqual(["first", "second"]);
});

it("fills the hole in the last row of two columns at once", async () => {
  expect((await render({ columns: "2", count: 7 })).host.asked).toEqual(["first"]);
  expect((await render({ columns: "2", count: 8 })).host.asked).toEqual([]);
  expect((await render({ columns: "1", count: 7 })).host.asked).toEqual([]);
});

it("is hidden from assistive technology and stops watching when it goes", async () => {
  const { fixture } = await render();
  const sentinel = document.querySelector("app-catalog-page-sentinel")!;
  expect(sentinel.getAttribute("aria-hidden")).toBe("true");
  fixture.destroy();
  expect(watching()).toEqual([]);
});
