import { computed, linkedSignal, untracked, type WritableSignal } from "@angular/core";
import { appSidebarProperties, type AppSidebarProps } from "@ui/components/app-sidebar-base.ts";

/** What the shell tells the sidebar. Everything left out has the default of ui/src. */
export type SidebarInputs = Partial<AppSidebarProps>;

export type SidebarHostElement = HTMLElement & AppSidebarProps;

const PROPERTY_KEYS = Object.keys(appSidebarProperties).filter(isPropertyKey);

export type SidebarProperties = {
  /** The element, with every sidebar property readable and writable on it. */
  readonly host: SidebarHostElement;
  /** Tracks all properties. */
  track(): void;
  read<K extends keyof AppSidebarProps>(key: K): AppSidebarProps[K];
};

/**
 * The sidebar owner of ui/src reads its properties from the custom element that hosts it. This
 * gives a plain element the same properties. A write by the owner, such as the navigation view,
 * holds until the shell passes another value for it.
 */
export function bindSidebarProperties(
  element: HTMLElement,
  inputs: () => SidebarInputs,
): SidebarProperties {
  const values = new Map<keyof AppSidebarProps, WritableSignal<unknown>>();
  for (const key of PROPERTY_KEYS) {
    const given = computed(() => {
      const value = inputs()[key];
      return value === undefined ? appSidebarProperties[key].default : value;
    });
    const value = linkedSignal<unknown>(() => given());
    values.set(key, value);
    Object.defineProperty(element, key, {
      configurable: true,
      get: () => untracked(value),
      set: (next: unknown) => value.set(next),
    });
  }
  // SAFETY: the loop defined every property that the owner reads.
  const host = element as SidebarHostElement;
  return {
    host,
    track: () => values.forEach((value) => value()),
    read(key) {
      values.get(key)?.();
      return host[key];
    },
  };
}

function isPropertyKey(key: string): key is keyof AppSidebarProps {
  return Object.hasOwn(appSidebarProperties, key);
}
