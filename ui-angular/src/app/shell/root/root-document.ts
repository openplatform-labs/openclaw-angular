import { DestroyRef, EnvironmentInjector, inject } from "@angular/core";
import { nativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { connectShellViewport } from "@ui/app/shell-viewport.ts";
import { connectNativeHost } from "../native/connect-native-host";

/**
 * Fits the document to its window and to the app that embeds it, for as long as the root
 * component lives. Call it with the element of that component when it is in the document.
 */
export function connectRootDocument(
  host: HTMLElement,
  destroyRef = inject(DestroyRef),
  injector = inject(EnvironmentInjector),
): void {
  destroyRef.onDestroy(connectShellViewport());
  const embed = nativeEmbedHost();
  host.ownerDocument.documentElement.classList.toggle("openclaw-native-embed", embed !== null);
  host.toggleAttribute(
    "data-native-titlebar",
    embed?.platform === "macos" &&
      embed.formFactor === "desktop" &&
      embed.surface === "conversation",
  );
  connectNativeHost(injector);
  // The page that reports an unsupported browser, and native apps, wait for this.
  window.dispatchEvent(new Event("openclaw-control-ui-rendered"));
}
