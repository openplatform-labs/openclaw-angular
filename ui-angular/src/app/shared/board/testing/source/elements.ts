import {
  ApplicationRef,
  type ComponentRef,
  createComponent as createAngularComponent,
  createEnvironmentInjector,
  effect,
  EnvironmentInjector,
  getDebugNode,
  type InputSignalWithTransform,
  reflectComponentType,
  signal,
  type Type,
  untracked,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
} from "@angular/core";
import { SIGNAL } from "@angular/core/primitives/signals";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { normalizeApplicationContext } from "@ui/test-helpers/application-context-fixtures.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { afterEach } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { getQueriesForElement } from "../../../../docks/browser/testing/queries";
import { prepareJsdomForCarbon } from "../../../carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../floating/testing/popover-dom";

export * from "@ui/test-helpers/application-context-fixtures.ts";

// Test support only: takes the place of solid-js and of the test helpers for Solid that the board
// tests of ui/src import, and makes our components the custom elements that these tests create.
// source-tests.config.mjs says which module of ui/src gets which file of this folder.

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const patched = new WeakSet<object>();

/** Draws in a microtask, as Solid does. Angular waits for a timer, which some tests replace. */
function drawInMicrotasks(): ApplicationRef {
  const application = TestBed.inject(ApplicationRef);
  const scheduler = TestBed.inject(ChangeDetectionScheduler);
  if (!patched.has(scheduler)) {
    patched.add(scheduler);
    const notify = scheduler.notify.bind(scheduler);
    let waiting = false;
    scheduler.notify = (source) => {
      notify(source);
      if (!waiting) {
        waiting = true;
        queueMicrotask(() => {
          waiting = false;
          if (!application.destroyed) {
            eraseRemoved();
            application.tick();
          }
        });
      }
    };
  }
  return application;
}

/** Elements that are in the document, and that nobody has drawn yet. */
const waiting = new Set<SourceElement>();
/** Elements that somebody has taken out of the document. Only moving one keeps its component. */
const removed = new Set<SourceElement>();

function eraseRemoved(): void {
  for (const element of removed) {
    removed.delete(element);
    if (!element.isConnected) {
      element.erase();
    }
  }
}

export function flush(): void {
  const application = drawInMicrotasks();
  if (application.destroyed) {
    return;
  }
  eraseRemoved();
  for (const element of waiting) {
    waiting.delete(element);
    element.drawFirst();
  }
  application.tick();
}

/** Takes the place of test-helpers/solid-settle.ts. */
export function waitForSolid<T>(
  assertion: () => T | Promise<T>,
  options?: Parameters<typeof waitForFast>[1],
): Promise<T> {
  return waitForFast(() => {
    flush();
    return assertion();
  }, options);
}

// ------------------------------------------------------------------------------- The application

const contexts = new WeakMap<Element, ApplicationContext>();

function contextOf(element: Element): ApplicationContext | null {
  for (let host: Element | null = element; host; host = host.parentElement) {
    const context = contexts.get(host);
    if (context) {
      return context;
    }
  }
  return null;
}

/** Takes the place of createApplicationContextProvider of test-helpers/application-context.ts. */
export function createApplicationContextProvider(context: ApplicationContext) {
  const host = document.createElement("div");
  contexts.set(host, normalizeApplicationContext(context));
  return Object.assign(host, {
    setContext(next: ApplicationContext) {
      contexts.set(host, normalizeApplicationContext(next));
      for (const element of host.querySelectorAll("*")) {
        if (element instanceof SourceElement) {
          element.drawAgain();
        }
      }
      flush();
    },
  });
}

type Drawn<T = unknown> = {
  readonly component: ComponentRef<T>;
  destroy(): void;
};

function draw<T>(
  type: Type<T>,
  element: HTMLElement,
  inputs: Iterable<readonly [string, unknown]>,
): Drawn<T> {
  const injector = createEnvironmentInjector(
    [{ provide: APPLICATION_CONTEXT, useFactory: () => contextOf(element) }],
    TestBed.inject(EnvironmentInjector),
  );
  const component = createAngularComponent(type, {
    environmentInjector: injector,
    hostElement: element,
  });
  for (const [name, value] of inputs) {
    component.setInput(name, value);
  }
  const application = drawInMicrotasks();
  application.attachView(component.hostView);
  application.tick();
  return {
    component,
    destroy() {
      component.destroy();
      injector.destroy();
    },
  };
}

// ------------------------------------------------------------------------------ Custom elements

type AnyInput = InputSignalWithTransform<unknown, unknown>;
const isInput = (value: unknown): value is AnyInput =>
  typeof value === "function" && SIGNAL in value;

class SourceElement extends HTMLElement {
  readonly #given = new Map<string, unknown>();
  #drawn: Drawn | undefined;
  #ours = false;

  protected get type(): Type<unknown> {
    throw new Error("This element has no component.");
  }

  protected get methods(): readonly string[] {
    return [];
  }

  connectedCallback(): void {
    // Angular has made this one itself, for a component in a template.
    if (!this.#ours && "__ngContext__" in this) {
      this.shareMembers();
      return;
    }
    if (this.#drawn) {
      return;
    }
    this.#ours = true;
    waiting.add(this);
    queueMicrotask(flush);
  }

  drawFirst(): void {
    this.#drawn = draw(this.type, this, this.#given);
    this.shareMembers();
  }

  /** Our components call each other. What a test puts on the element has to count there too. */
  private shareMembers(): void {
    const component = this.component();
    for (const name of component ? this.methods : []) {
      Object.defineProperty(component, name, {
        configurable: true,
        value: (...args: unknown[]) => Reflect.apply(Reflect.get(this, name), this, args),
      });
    }
  }

  disconnectedCallback(): void {
    waiting.delete(this);
    removed.add(this);
    queueMicrotask(eraseRemoved);
  }

  erase(): void {
    const drawn = this.#drawn;
    this.#drawn = undefined;
    drawn?.destroy();
    if (drawn) {
      this.replaceChildren();
    }
  }

  /** Angular takes the element of a destroyed component out of the document. */
  drawAgain(): void {
    const { parentNode, nextSibling } = this;
    if (this.#drawn && parentNode) {
      this.erase();
      parentNode.insertBefore(this, nextSibling);
    }
  }

  component(): object | undefined {
    const instance: unknown = getDebugNode(this)?.componentInstance;
    return instance instanceof this.type ? instance : undefined;
  }

  readInput(name: string): unknown {
    const component = this.component();
    const input: unknown = component && Reflect.get(component, name);
    return typeof input === "function" ? untracked(() => input()) : this.#given.get(name);
  }

  writeInput(name: string, value: unknown): void {
    this.#given.set(name, value);
    // A component that is about to go gets no more changes.
    if (this.#drawn && !this.isConnected) {
      return;
    }
    if (this.#drawn) {
      this.#drawn.component.setInput(name, value);
      return;
    }
    const component = this.component();
    const input: unknown = component && Reflect.get(component, name);
    if (isInput(input)) {
      const node = input[SIGNAL];
      node.applyValueToInputSignal(node, node.transformFn ? node.transformFn(value) : value);
    }
  }

  get updateComplete(): Promise<boolean> {
    return (async () => {
      for (let round = 0; round < 12; round += 1) {
        await Promise.resolve();
        flush();
      }
      return true;
    })();
  }
}

/** Defines `tag` as the original does, with the inputs of `type`, its `methods` and its `getters`. */
export function defineElement(
  tag: string,
  type: Type<unknown>,
  { methods = [], getters = [] }: { methods?: string[]; getters?: string[] } = {},
): void {
  if (customElements.get(tag)) {
    return;
  }
  class Element extends SourceElement {
    protected override get type() {
      return type;
    }

    protected override get methods() {
      return methods;
    }
  }
  for (const { propName } of reflectComponentType(type)?.inputs ?? []) {
    Object.defineProperty(Element.prototype, propName, {
      configurable: true,
      get(this: Element) {
        return this.readInput(propName);
      },
      set(this: Element, value: unknown) {
        this.writeInput(propName, value);
      },
    });
  }
  for (const name of getters) {
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      get(this: Element) {
        const component = this.component();
        return component && Reflect.get(component, name);
      },
    });
  }
  for (const name of methods) {
    const method: unknown = Reflect.get(type.prototype, name);
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      writable: true,
      value(this: Element, ...args: unknown[]) {
        const component = this.component();
        return component && typeof method === "function"
          ? Reflect.apply(method, component, args)
          : undefined;
      },
    });
  }
  customElements.define(tag, Element);
}

// ----------------------------------------------------------------------------- What JSX becomes

type Props = Readonly<Record<string, unknown>>;
export type Drawable = {
  readonly type: Type<unknown>;
  readonly tag: string;
  inputs(props: Props): Props;
};
type Drawing = { readonly drawable: Drawable; readonly props: Props };
type Drawings = Node | Drawing | readonly Drawings[] | undefined;

export function drawable(
  tag: string,
  type: Type<unknown>,
  inputs: (props: Props) => Props = (props) => props,
): Drawable {
  return { tag, type, inputs };
}

export const Fragment = Symbol("Fragment");

export function h(
  type: Drawable | typeof Fragment | ((props: Props) => Drawings) | string,
  props: Props | null,
  ...children: Drawings[]
): Drawings {
  if (type === Fragment) {
    return children;
  }
  if (typeof type === "function") {
    return type(props ?? {});
  }
  return typeof type === "object" ? { drawable: type, props: props ?? {} } : undefined;
}

/** What the tests use of solid-js. */
export function createSignal<T>(initial: T) {
  const value = signal(initial);
  return [
    () => value(),
    (next: T | ((previous: T) => T)) => {
      value.set(next instanceof Function ? next(untracked(value)) : next);
      return untracked(value);
    },
  ] as const;
}

const mounted = new Set<() => void>();
afterEach(() => {
  for (const unmount of mounted) {
    unmount();
  }
});

/** Takes the place of test-helpers/mount-solid.ts. */
export function mountSolid(view: () => Drawings, options: { container?: HTMLElement } = {}) {
  const container = options.container ?? document.body.appendChild(document.createElement("div"));
  const flatten = (content: Drawings): (Node | Drawing)[] =>
    content === undefined
      ? []
      : Array.isArray(content)
        ? content.flatMap(flatten)
        : [content as Node | Drawing];
  const drawn: Drawn[] = [];
  const nodes: Node[] = [];
  for (const part of flatten(untracked(view))) {
    if (part instanceof Node) {
      nodes.push(part);
      container.append(part);
    } else {
      const element = container.appendChild(document.createElement(part.drawable.tag));
      nodes.push(element);
      drawn.push(
        draw(part.drawable.type, element, Object.entries(part.drawable.inputs(part.props))),
      );
    }
  }
  const watcher = effect(
    () => {
      const drawings = flatten(view()).filter((part) => !(part instanceof Node));
      untracked(() =>
        drawings.forEach(({ drawable: { inputs }, props }, index) => {
          for (const [name, value] of Object.entries(inputs(props))) {
            drawn[index]?.component.setInput(name, value);
          }
        }),
      );
    },
    { injector: TestBed.inject(EnvironmentInjector), manualCleanup: true },
  );
  flush();
  const unmount = () => {
    if (!mounted.delete(unmount)) {
      return;
    }
    watcher.destroy();
    drawn.forEach((part) => part.destroy());
    for (const node of nodes) {
      const inside = node instanceof Element ? [node, ...node.querySelectorAll("*")] : [];
      inside.forEach((element) => element instanceof SourceElement && element.erase());
      node.parentNode?.removeChild(node);
    }
    if (!options.container) {
      container.remove();
    }
  };
  mounted.add(unmount);
  return { ...getQueriesForElement(container), container, unmount };
}
