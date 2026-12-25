import { effect, linkedSignal, type Signal, untracked, type WritableSignal } from "@angular/core";
import type { McpAppViewElement, McpAppViewProps } from "@ui/components/mcp-app-view-types.ts";

export type { McpAppViewElement, McpAppViewProps };

export type McpAppViewState = {
  readonly [Key in keyof McpAppViewProps]: WritableSignal<McpAppViewProps[Key]>;
};

type Given = { readonly [Key in keyof McpAppViewProps]: Signal<McpAppViewProps[Key]> };

/**
 * Makes the inputs of the view properties of its element, because ui/src reads them there and also
 * sets some, such as `displayMode`. A value that is set holds until the input gets another one.
 * `changed` is called after every change of either kind.
 */
export function defineViewProperties(
  host: HTMLElement,
  given: Given,
  changed: () => void,
): McpAppViewState {
  const define = <Key extends keyof McpAppViewProps>(
    key: Key,
  ): WritableSignal<McpAppViewProps[Key]> => {
    const current = linkedSignal(() => given[key]());
    Object.defineProperty(host, key, {
      configurable: true,
      enumerable: true,
      get: () => current(),
      set(value: McpAppViewProps[Key]) {
        if (!Object.is(untracked(current), value)) {
          current.set(value);
          untracked(changed);
        }
      },
    });
    return current;
  };
  const state: McpAppViewState = {
    sessionKey: define("sessionKey"),
    agentId: define("agentId"),
    viewId: define("viewId"),
    height: define("height"),
    fillContainer: define("fillContainer"),
    surface: define("surface"),
    title: define("title"),
    deepLink: define("deepLink"),
    onRelaunch: define("onRelaunch"),
    onHeightChange: define("onHeightChange"),
    relaunching: define("relaunching"),
    displayMode: define("displayMode"),
    sidebar: define("sidebar"),
  };
  effect(() => {
    for (const current of Object.values(state)) {
      current();
    }
    untracked(changed);
  });
  return state;
}

declare global {
  interface HTMLElementTagNameMap {
    "mcp-app-view": McpAppViewElement;
  }
}
