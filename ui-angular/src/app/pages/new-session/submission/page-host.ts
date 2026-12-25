import { afterNextRender, type Injector } from "@angular/core";
import type {
  NewSessionPageProps,
  PageHost,
} from "@ui/pages/new-session/new-session-page-owner.ts";

export type NewSessionHost = {
  /** The identity of the page for the page owner. It never enters the document. */
  readonly page: PageHost;
  readonly data: NewSessionPageProps["data"];
  setData(data: NewSessionPageProps["data"]): void;
  /** Connects the page to the component that shows it now, until the returned function runs. */
  mount(element: HTMLElement, injector: Injector): () => void;
};

/**
 * The page owner of ui/src identifies its page by an element. A failed background creation brings
 * that page back, but Angular has destroyed its component by then: the page therefore is a
 * detached element, and the component that shows it takes its place where the document is asked.
 */
export function createPageHost(focusComposer: () => void): NewSessionHost {
  let mounted: { element: HTMLElement; injector: Injector } | undefined;
  const waiting = new Set<(rendered: boolean) => void>();
  const initial: NewSessionPageProps = {
    data: undefined,
    navDrawerOpen: false,
    gatewayStatus: null,
  };
  const page = Object.assign(document.createElement("div"), {
    ...initial,
    focusComposer,
    updateComplete: Promise.resolve(false),
  });
  const contains = page.contains.bind(page);
  page.contains = (other) => mounted?.element.contains(other) ?? contains(other);
  Object.defineProperty(page, "updateComplete", {
    get: () =>
      new Promise<boolean>((resolve) => {
        if (!mounted) {
          resolve(false);
          return;
        }
        const settle = (rendered: boolean) => {
          waiting.delete(settle);
          resolve(rendered);
        };
        waiting.add(settle);
        afterNextRender({ read: () => settle(true) }, { injector: mounted.injector });
      }),
  });
  return {
    page,
    get data() {
      return page.data;
    },
    setData(data) {
      page.data = data;
    },
    mount(element, injector) {
      const current = { element, injector };
      mounted = current;
      return () => {
        if (mounted === current) {
          mounted = undefined;
          for (const settle of waiting) {
            settle(false);
          }
        }
      };
    },
  };
}
