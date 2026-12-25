import { afterRenderEffect, DestroyRef, ElementRef } from "@angular/core";
import { shellLayoutOwnerForHost, type ShellLayoutTraits } from "@ui/app/shell-layout-owner.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";

/**
 * For the parts of a page, in place of ShellLayoutBoundary: the layout they need from the shell,
 * for as long as they exist. Outside the shell it does nothing.
 */
export function reportShellLayout(
  traits: () => ShellLayoutTraits,
  options: AdapterOptions = {},
): void {
  const injector = adapterInjector(reportShellLayout, options);
  const host = injector.get<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const token = {};
  let retire: (() => void) | undefined;
  afterRenderEffect(
    {
      // Before anything measures the page.
      write: () => {
        const next = traits();
        const owner = shellLayoutOwnerForHost(host);
        if (owner) {
          retire ??= () => owner.clear(token);
          owner.record(token, host, next);
        }
      },
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => retire?.());
}

/** For the composer: cards that float at the bottom of the shell must not cover this element. */
export function registerFooterControl(options: AdapterOptions = {}): void {
  const injector = adapterInjector(registerFooterControl, options);
  const host = injector.get<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  let release: (() => void) | undefined;
  afterRenderEffect(
    {
      write: () => {
        release ??= shellLayoutOwnerForHost(host)?.registerFooterControlSurface(host);
      },
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => release?.());
}
