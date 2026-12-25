import { computed, linkedSignal, untracked } from "@angular/core";
import type { LinkReaderPanelProps } from "@ui/components/link-reader-panel-lifecycle.ts";
import { EMPTY_LINK_READERS } from "@ui/components/link-reader-target.ts";

/** Called with an element that scrolls. The returned function runs when the element leaves. */
export type ScrollPortRef = (element: HTMLElement) => void | (() => void);

/** The members of the element that are inputs. */
export type LinkReaderPanelMembers = LinkReaderPanelProps & {
  /** Fades the edges of what scrolls in the panel on a phone. */
  onScrollPortRef: ScrollPortRef | undefined;
};

/**
 * Where the panel is and what it is connected to. An object with getters works too: the panel
 * follows the signals that they read. What is missing or undefined has the default of ui/src.
 */
export type LinkReaderPanelInputs = Partial<Readonly<LinkReaderPanelMembers>>;

const DEFAULTS: LinkReaderPanelMembers = {
  client: null,
  available: false,
  agentId: undefined,
  readers: EMPTY_LINK_READERS,
  suppressed: false,
  embedded: false,
  mobile: false,
  presented: false,
  tabsInHeader: false,
  sessionKey: "",
  onClose: undefined,
  onScrollPortRef: undefined,
};

type InputName = keyof LinkReaderPanelMembers;
// SAFETY: the object literal above has the members of LinkReaderPanelMembers and no others.
const NAMES = Object.keys(DEFAULTS) as InputName[];

function connectInput<Key extends InputName>(
  element: HTMLElement,
  name: Key,
  inputs: () => LinkReaderPanelInputs,
  changed: () => void,
): () => unknown {
  const given = computed(() => {
    const value: LinkReaderPanelMembers[Key] | undefined = inputs()[name];
    return value ?? DEFAULTS[name];
  });
  const current = linkedSignal(() => given());
  Object.defineProperty(element, name, {
    configurable: true,
    enumerable: true,
    get: () => current(),
    set(value: LinkReaderPanelMembers[Key]) {
      if (!Object.is(untracked(current), value)) {
        current.set(value);
        untracked(changed);
      }
    },
  });
  return current;
}

/**
 * Makes the inputs members of the element, as the code of ui/src has them. A value that is set on
 * the element is reported at once and holds until the next input. `read` reads all of them.
 */
export function connectPanelInputs(
  element: HTMLElement,
  inputs: () => LinkReaderPanelInputs,
  changed: () => void,
): { readonly element: HTMLElement & LinkReaderPanelMembers; read(): void } {
  const all = NAMES.map((name) => connectInput(element, name, inputs, changed));
  return {
    // SAFETY: every input is now a member of the element.
    element: element as HTMLElement & LinkReaderPanelMembers,
    read: () => all.forEach((read) => read()),
  };
}
