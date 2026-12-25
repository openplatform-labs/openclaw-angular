import { createComponent, type EnvironmentInjector } from "@angular/core";
import { nativeEmbedHost } from "@ui/app/native-web-chrome.ts";

/**
 * What the document itself has to do inside a native app that shows a page without navigation: its
 * look. The bridges with messages start in core/runtime/application-context.ts, and main.ts greets
 * a page that shows several gateways. A browser loads nothing.
 */
export function connectNativeHost(injector: EnvironmentInjector): void {
  if (nativeEmbedHost()) {
    void addEmbedStyles(injector).catch((error: unknown) => {
      console.warn("OpenClaw native embed styles failed to load.", error);
    });
  }
}

async function addEmbedStyles(environmentInjector: EnvironmentInjector): Promise<void> {
  const { NativeEmbedStyles } = await import("./native-embed-styles");
  // Its styles stay in the document as long as the component lives, which is as long as the app.
  if (!environmentInjector.destroyed) {
    createComponent(NativeEmbedStyles, { environmentInjector });
  }
}
