import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  numberAttribute,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { MascotAnimator } from "@ui/components/mascot-animator.ts";
import { drawMascot } from "@ui/components/mascot-canvas.ts";
import {
  MASCOT_MOODS,
  mascotPalette,
  staticMascotPose,
  type MascotMood,
  type MascotPose,
} from "@ui/components/mascot-pose.ts";
import { observeDocumentRootAttributes } from "@ui/lib/reactive/document-root-attributes.ts";
import { createIntersectionObserver } from "../../core/adapters/observers";
import { createDocumentVisibility, createMediaQuery } from "../content/platform";
import { themeBranding } from "./theme-branding";
import { ThemeBrandIcon } from "./theme-brand-icon";

const DEFAULT_SIZE = 120;

/**
 * OpenClaw's mascot, drawn on a canvas. It stands still for people who prefer reduced motion, on a
 * hidden page and outside the visible area. A theme without the lobster shows its own icon instead.
 */
@Component({
  selector: "openclaw-mascot",
  imports: [ThemeBrandIcon],
  template: `
    @if (hasLobster()) {
      <canvas #canvas></canvas>
    } @else {
      <span class="openclaw-mascot--neutral">
        <openclaw-theme-brand-icon [branding]="branding()" />
      </span>
    }
  `,
  styles: `
    openclaw-mascot {
      display: inline-block;
      width: var(--openclaw-mascot-size, 120px);
      height: var(--openclaw-mascot-size, 120px);
      overflow: visible;
      contain: layout style;
      pointer-events: none;
      line-height: 0;
    }

    openclaw-mascot > canvas {
      display: block;
      width: 100%;
      height: 100%;
      will-change: transform;
    }

    openclaw-mascot > .openclaw-mascot--neutral,
    openclaw-mascot > .openclaw-mascot--neutral svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    "aria-hidden": "true",
    "[attr.mood]": "mood()",
    "[style.--openclaw-mascot-size.px]": "drawnSize()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenclawMascot {
  readonly mood = input<MascotMood>("idle");
  /** In CSS pixels. */
  readonly size = input(DEFAULT_SIZE, {
    transform: (value: unknown) => numberAttribute(value, DEFAULT_SIZE),
  });
  readonly tease = input(false, { transform: booleanAttribute });

  protected readonly branding = themeBranding();
  protected readonly hasLobster = computed(() => this.branding().brandIcon === "claw");
  protected readonly drawnSize = computed(() => {
    const size = this.size();
    return Number.isFinite(size) && size > 0 ? size : DEFAULT_SIZE;
  });

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>("canvas");
  private readonly knownMood = computed(() =>
    MASCOT_MOODS.includes(this.mood()) ? this.mood() : "idle",
  );
  private readonly reducedMotion = createMediaQuery("(prefers-reduced-motion: reduce)");
  private readonly documentVisible = createDocumentVisibility();
  private readonly onScreen = signal(typeof IntersectionObserver === "undefined");
  private readonly animator = signal<MascotAnimator | undefined>(undefined);
  private readonly themeRevision = signal(0);
  private readonly wantsMotion = computed(
    () =>
      this.canvas() !== undefined &&
      this.onScreen() &&
      this.documentVisible() &&
      !this.reducedMotion(),
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(
      observeDocumentRootAttributes(document, ["data-theme-mode", "data-theme-mascot"], () =>
        this.themeRevision.update((revision) => revision + 1),
      ),
    );
    if (typeof IntersectionObserver !== "undefined") {
      createIntersectionObserver(
        () => [host],
        (entries) => this.onScreen.set(entries.some((entry) => entry.isIntersecting)),
      );
    }

    let requested = false;
    effect(() => {
      if (this.wantsMotion() && !requested) {
        requested = true;
        void loadAnimator().then((animator) => {
          if (!destroyRef.destroyed) {
            this.animator.set(animator);
          }
        });
      }
    });

    afterRenderEffect({
      write: () => {
        const canvas = this.canvas()?.nativeElement;
        const animator = this.animator();
        const mood = this.knownMood();
        const tease = this.tease();
        const size = this.drawnSize();
        const still = this.reducedMotion();
        this.themeRevision();
        untracked(() => {
          const time = performance.now() / 1_000;
          animator?.setMood(mood, time);
          animator?.setTease(tease, time);
          if (canvas) {
            draw(canvas, still || !animator ? staticMascotPose(mood) : animator.poseAt(time), size);
          }
        });
      },
    });

    afterRenderEffect({
      read: (onCleanup) => {
        const canvas = this.canvas()?.nativeElement;
        const animator = this.animator();
        const size = this.drawnSize();
        if (!canvas || !animator || !this.wantsMotion()) {
          return;
        }
        const next = (timestamp: number) => {
          draw(canvas, animator.poseAt(timestamp / 1_000), size);
          frame = window.requestAnimationFrame(next);
        };
        let frame = window.requestAnimationFrame(next);
        onCleanup(() => window.cancelAnimationFrame(frame));
      },
    });
  }
}

/** Without the animator the mascot keeps standing still. */
async function loadAnimator(): Promise<MascotAnimator | undefined> {
  try {
    const { MascotAnimator } = await import("@ui/components/mascot-animator.ts");
    return new MascotAnimator();
  } catch {
    return undefined;
  }
}

function draw(canvas: HTMLCanvasElement, pose: MascotPose, size: number): void {
  const context = typeof Path2D === "undefined" ? null : canvas.getContext("2d");
  if (!context) {
    return;
  }
  const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
  const pixels = Math.round(size * pixelRatio);
  if (canvas.width !== pixels || canvas.height !== pixels) {
    canvas.width = pixels;
    canvas.height = pixels;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, size, size);
  const light = document.documentElement.dataset["themeMode"] === "light";
  drawMascot(pose, mascotPalette(light), context, size);
  canvas.style.transform = `translate3d(0, ${(pose.floatOffset * size) / 120}px, 0)`;
}
