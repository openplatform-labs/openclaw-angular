import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  untracked,
} from "@angular/core";
import { loadDragPreview, previewDrag } from "@ui/app/drag-preview.ts";
import { NAV_WIDTH_MAX, NAV_WIDTH_MIN } from "@ui/app/settings.ts";
import { observeWindowResize } from "@ui/lib/reactive/window-resize.ts";
import type { ShellFrame } from "./shell-frame";

/**
 * The divider between the sidebar and the page. Bind `ratio`, `minRatio`, `maxRatio` and `width`
 * (as measureSize) to a resizableDivider, and its outputs to the three methods. Show it while
 * `available()`.
 */
export function createSidebarResize(frame: ShellFrame, injector = inject(Injector)) {
  const destroyRef = injector.get(DestroyRef);
  const windowSize = signal(0);
  const preview = signal<number | undefined>(undefined);
  const resizing = signal(false);
  let pending: number | undefined;

  const width = computed(() => {
    windowSize();
    return frame.view().shellWidth;
  });
  const share = (pixels: () => number) => computed(() => pixels() / width());
  const finish = () => {
    preview.set(undefined);
    previewDrag({ nav: undefined });
    if (untracked(resizing)) {
      // The final width must be laid out before the transitions come back.
      frame.shellElement?.getBoundingClientRect();
      resizing.set(false);
    }
  };
  destroyRef.onDestroy(
    observeWindowResize(window, () => windowSize.update((revision) => revision + 1)),
  );
  destroyRef.onDestroy(finish);

  return {
    available: computed(() => frame.view().sidebarProperties.sidebarAlongsidePage),
    width,
    ratio: share(() => frame.view().expandedNavWidth),
    minRatio: share(() => NAV_WIDTH_MIN + frame.view().railWidth),
    maxRatio: share(() => NAV_WIDTH_MAX + frame.view().railWidth),
    /** For aria-valuetext. */
    valueText: computed(() => `${preview() ?? frame.view().expandedNavWidth} pixels`),
    /** The pointer moves the divider: `shell--nav-resizing`, which stops the transitions. */
    resizing: resizing.asReadonly(),
    start(): void {
      void loadDragPreview();
      resizing.set(true);
    },
    resize(ratio: number): void {
      pending = Math.round(ratio * untracked(width));
      preview.set(pending);
      previewDrag({ nav: pending });
    },
    end(): void {
      if (pending !== undefined) {
        const { context, railWidth } = untracked(frame.view);
        const navWidth = pending - railWidth;
        pending = undefined;
        if (navWidth !== context.navigation.snapshot.navWidth) {
          context.navigation.update({ navWidth });
        }
      }
      if (!destroyRef.destroyed) {
        afterNextRender({ mixedReadWrite: finish }, { injector });
      }
    },
  };
}
