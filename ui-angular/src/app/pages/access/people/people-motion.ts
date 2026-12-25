import {
  afterNextRender,
  booleanAttribute,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injectable,
  Injector,
  input,
  type OnInit,
} from "@angular/core";

type MotionGroup = { requestId?: string; watchContent?: boolean };

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Cards and rows of the page change their height smoothly, new rows fade in, and a request that was
 * decided closes before the next state appears. Port of ui/src/pages/access/people-motion.ts.
 */
@Injectable()
export class PeopleMotion {
  readonly #injector = inject(Injector);
  readonly #groups = new Set<HTMLElement>();
  readonly #watchContent = new Set<HTMLElement>();
  readonly #requests = new Map<string, HTMLElement>();
  readonly #running = new Map<HTMLElement, () => void>();
  readonly #exits = new Map<HTMLElement, Promise<void>>();
  #prepared: ReadonlyMap<HTMLElement, number> = new Map();
  #destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#destroyed = true;
      for (const stop of this.#running.values()) stop();
    });
  }

  /** The heights at the last change. */
  get prepared(): ReadonlyMap<HTMLElement, number> {
    return this.#prepared;
  }

  add(element: HTMLElement, { requestId, watchContent }: MotionGroup): () => void {
    this.#groups.add(element);
    if (watchContent) this.#watchContent.add(element);
    if (requestId) this.#requests.set(requestId, element);
    return () => {
      this.#running.get(element)?.();
      this.#groups.delete(element);
      this.#watchContent.delete(element);
      this.#exits.delete(element);
      if (requestId && this.#requests.get(requestId) === element) {
        this.#requests.delete(requestId);
      }
    };
  }

  /** Measures now. Call what it returns when the change is on the page. */
  prepare(): () => void {
    const before = new Map<HTMLElement, number>();
    for (const element of this.#groups) {
      if (element.isConnected && !this.#exits.has(element)) {
        before.set(element, element.getBoundingClientRect().height);
      }
    }
    for (const element of before.keys()) this.#running.get(element)?.();
    this.#prepared = before;
    return () => {
      if (this.#destroyed || reducedMotion()) return;
      const after = [...before]
        .filter(([element]) => element.isConnected)
        .map(([element, height]) => ({
          element,
          height,
          next: element.getBoundingClientRect().height,
        }));
      for (const { element, height, next } of after) {
        if (Math.abs(next - height) >= 1) this.#animate(element, height, next);
      }
    };
  }

  update(change: () => void): void {
    if (this.#destroyed) return;
    const finish = this.prepare();
    change();
    afterNextRender({ mixedReadWrite: finish }, { injector: this.#injector });
  }

  /** Closes the rows of the requests that are not in `remaining`, and waits for it. */
  async leaveRequests(remaining: ReadonlySet<string>): Promise<void> {
    const departing = [...this.#requests].filter(
      ([id, element]) => !remaining.has(id) && !this.#exits.has(element),
    );
    const heights = new Map(
      departing.map(([, element]) => [element, element.getBoundingClientRect().height]),
    );
    for (const container of this.#groups) {
      if (departing.some(([, element]) => container.contains(element))) {
        this.#running.get(container)?.();
      }
    }
    const pending: Promise<void>[] = [];
    for (const [id, element] of this.#requests) {
      if (remaining.has(id)) {
        if (this.#exits.has(element)) {
          this.#running.get(element)?.();
          this.#exits.delete(element);
          element.classList.remove("ocid-access__gone");
          element.style.height = "";
        }
        continue;
      }
      const exit =
        this.#exits.get(element) ??
        (reducedMotion() ? undefined : this.#leave(element, heights.get(element) ?? 0));
      if (exit) pending.push(exit);
    }
    await Promise.all(pending);
  }

  #leave(element: HTMLElement, height: number): Promise<void> {
    this.#running.get(element)?.();
    element.style.height = `${height}px`;
    element.getBoundingClientRect();
    element.classList.add("ocid-access__gone");
    element.style.height = "0px";
    const exit = new Promise<void>((resolve) => {
      const finish = () => {
        window.clearTimeout(timer);
        this.#running.delete(element);
        resolve();
      };
      const timer = window.setTimeout(finish, 280);
      this.#running.set(element, finish);
    });
    this.#exits.set(element, exit);
    return exit;
  }

  #animate(element: HTMLElement, height: number, next: number): void {
    element.style.height = `${height}px`;
    element.style.overflow = "hidden";
    element.style.alignContent = "start";
    element.getBoundingClientRect();
    element.style.transition = "height .28s cubic-bezier(.2,.8,.2,1)";
    element.style.height = `${next}px`;
    const observer = this.#watchContent.has(element) ? this.#follow(element) : undefined;
    const clear = () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      element.style.height = "";
      element.style.overflow = "";
      element.style.alignContent = "";
      element.style.transition = "";
      this.#running.delete(element);
    };
    const timer = window.setTimeout(clear, 300);
    this.#running.set(element, clear);
  }

  /** Starts again when the content changes its own height meanwhile. */
  #follow(element: HTMLElement): ResizeObserver {
    const heightOf = (child: Element) => child.getBoundingClientRect().height;
    const sizes = new Map([...element.children].map((child) => [child, heightOf(child)]));
    const observer = new ResizeObserver(() => {
      if ([...sizes].some(([child, size]) => Math.abs(heightOf(child) - size) >= 1)) {
        this.prepare()();
      }
    });
    for (const child of sizes.keys()) observer.observe(child);
    return observer;
  }
}

/** A card, list or row whose height follows its content smoothly. */
@Directive({ selector: "[appMotionGroup]" })
export class MotionGroupDirective implements OnInit {
  /** The request that this row shows. The row closes when the request is gone. */
  readonly requestId = input<string>();
  readonly watchContent = input(false, { transform: booleanAttribute });

  private readonly motion = inject(PeopleMotion);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.destroyRef.onDestroy(
      this.motion.add(this.element, {
        requestId: this.requestId(),
        watchContent: this.watchContent(),
      }),
    );
  }
}

/** A row that fades in, unless it comes with the whole page. */
@Directive({ selector: "[appMotionEnter]" })
export class MotionEnterDirective {
  constructor() {
    const { prepared } = inject(PeopleMotion);
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender({
      write: () => {
        const opening = [...prepared].some(
          ([container, height]) => height < 2 && container.contains(element),
        );
        if (prepared.size && !opening) element.classList.add("ocid-access__enter");
      },
    });
  }
}
