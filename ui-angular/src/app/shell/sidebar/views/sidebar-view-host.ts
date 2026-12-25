import { computed, untracked, type Signal, type ValueEqualityFn } from "@angular/core";
import type { SidebarHost } from "../frame/sidebar-context";
import type { SidebarOwner } from "../session-data/sidebar-owner";

type OwnerSource<Owner> = {
  readonly owner: Owner;
  /** Runs `read` again after each publication of the owner. */
  select<T>(read: () => T): Signal<T>;
};

/**
 * The `host` of a view: SidebarHost, reduced to what the view reads. `Owner` is that part of the
 * sidebar owner, and `Members` names the parts used beside it.
 */
export type SidebarViewHost<Owner, Members extends keyof SidebarHost = never> = Pick<
  SidebarHost,
  Members
> &
  OwnerSource<Owner>;

/** What a link of the sidebar needs: where the pages are, which one is open, and how to go. */
export type SidebarNavigationOwner = Pick<
  SidebarOwner,
  "activeRouteId" | "basePath" | "onNavigate"
>;

/** The host of a view outside the sidebar. `owner` reads signals and returns a new object. */
export function viewHost<Owner extends object>(owner: () => Owner): SidebarViewHost<Owner> {
  const current = computed(owner);
  return {
    get owner() {
      return untracked(current);
    },
    select: (read) =>
      computed(() => {
        current();
        return read();
      }),
  };
}

const publications = new WeakMap<object, Signal<object>>();

/** A new value after each publication of the sidebar. */
function published(host: OwnerSource<unknown>): Signal<object> {
  let changes = publications.get(host);
  if (!changes) {
    changes = host.select(() => ({}));
    publications.set(host, changes);
  }
  return changes;
}

/**
 * Reads the owner again after each publication and whenever `input` changes. The owner mutates in
 * place, so give `equal` where a new object may say the same. Signals read in `read` do not count.
 */
export function ownerReader<Owner, Input = void>(
  host: () => OwnerSource<Owner>,
  input: () => Input,
) {
  return <T>(read: (owner: Owner, value: Input) => T, equal?: ValueEqualityFn<T>): Signal<T> =>
    computed(
      () => {
        const source = host();
        published(source)();
        const value = input();
        return untracked(() => read(source.owner, value));
      },
      { equal },
    );
}
