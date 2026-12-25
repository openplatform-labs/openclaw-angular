import { inject, provideAppInitializer, type EnvironmentProviders } from "@angular/core";
import { adoptBootComposer, finishBootFrame } from "@ui/app/boot-composer.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { APPLICATION_RUNTIME } from "../runtime/application-runtime.token";

function settled(asset: Element): Promise<void> {
  return new Promise((resolve) => {
    const ready = () => {
      stopLoad();
      stopError();
      resolve();
    };
    const stopLoad = listen(asset, "load", ready);
    const stopError = listen(asset, "error", ready);
  });
}

/**
 * index.html shows its frame before the style sheet and the colours of a chosen theme arrive. The
 * app waits for both, so that its first view already has them.
 */
export async function bootStylesReady(): Promise<void> {
  const styles = document.getElementById("openclaw-boot-styles");
  if (styles instanceof HTMLLinkElement && styles.media === "print") {
    if (!styles.sheet && document.readyState !== "complete") {
      await settled(styles);
    }
    styles.media = "all";
  }
  // The script in index.html removes the mark once they arrived.
  const palette = document.getElementById("openclaw-boot-theme");
  if (palette) {
    await settled(palette);
  }
}

/** Keeps the message box of the frame, with what was typed into it, for the first view. */
export function provideBootFrame(): EnvironmentProviders {
  return provideAppInitializer(() => {
    const runtime = inject(APPLICATION_RUNTIME);
    adoptBootComposer(runtime.documentMode === null && runtime.focusLocation === null);
    if (!runtime.warmBoot) {
      finishBootFrame();
    }
  });
}
