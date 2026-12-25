import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  type BackgroundPreference,
  DEFAULT_BACKGROUND_PREFERENCE,
} from "@openclaw/gateway-protocol/schema/background-preferences";
import { subscribeBrowserAuthRestored } from "@ui/app/browser-http.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { resolveProfileAppearancePrefs } from "@ui/app/server-prefs-profile.ts";
import {
  backgroundPaletteKey,
  readBackgroundOpacityLimit,
} from "@ui/components/session-background-contrast.ts";
import {
  backgroundImageReadIdentity,
  readBackgroundImage,
} from "@ui/components/session-background-image.ts";
import { observeDocumentRootAttributes } from "@ui/lib/reactive/document-root-attributes.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { backgroundSourceForSurface, type SessionBackgroundSurface } from "./background-activation";
import { createBackgroundFadeLayout } from "./background-fade-layout";
import {
  type BackgroundPhoto,
  publishPhoto,
  releasePhoto,
  requestPhoto,
  sharePhoto,
} from "./background-photos";
import type { SessionBackgroundLayoutTarget } from "./session-background-layout";

const FULL_BLEED_MAX_OPACITY = 0.7;
const NO_ARTWORK =
  "(forced-colors: active), (prefers-contrast: more), (prefers-reduced-transparency: reduce)";

type Artwork = { readonly kind: "theme" | "custom"; readonly opacity: number };

/** The picture of a SessionBackground, which loads this when there is one to show. */
@Component({
  selector: "app-session-background-content",
  template: `
    @if (artwork(); as artwork) {
      @if (artwork.kind === "theme") {
        <div
          class="session-background__image session-background__image--theme"
          [style.opacity]="artwork.opacity"
        ></div>
      } @else if (image(); as url) {
        <img
          #photo
          class="session-background__image"
          alt=""
          decoding="auto"
          draggable="false"
          [style.opacity]="artwork.opacity"
          [src]="url"
          (error)="imageFailed()"
        />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionBackgroundContent {
  /** The element of the SessionBackground around it. */
  readonly host = input.required<HTMLElement>();
  readonly context = input<ApplicationContext>();
  readonly surface = input.required<SessionBackgroundSurface>();
  readonly presented = input(true);
  readonly preferenceOverride = input<BackgroundPreference>();
  readonly layoutTargets = input<readonly SessionBackgroundLayoutTarget[]>();

  protected readonly artwork = signal<Artwork | null>(null, {
    equal: (a, b) => a === b || (a?.kind === b?.kind && a?.opacity === b?.opacity),
  });
  protected readonly image = signal<string | undefined>(undefined);

  private readonly photoElement = viewChild<ElementRef<HTMLImageElement>>("photo");
  private readonly revision = signal(0);
  private readonly accessibility =
    typeof matchMedia === "function" ? matchMedia(NO_ARTWORK) : null;
  private fadeLayout: ReturnType<typeof createBackgroundFadeLayout> | undefined;
  private request: BackgroundPhoto | null = null;
  private failedIdentity: string | null = null;
  private surfaceElement: HTMLElement | null = null;
  private paletteKey = "";
  private opacityLimit = 0;

  constructor() {
    effect((onCleanup) => {
      const context = this.context();
      const stops = untracked(() => {
        // The picture of a user who signed out goes at once, not with the next frame.
        const changed = () => {
          this.retireChangedImage();
          this.notify();
        };
        this.notify();
        return [context?.theme.subscribe(changed), context?.gateway.subscribe(changed)];
      });
      onCleanup(() => stops.forEach((stop) => stop?.()));
    });
    afterRenderEffect(() => {
      this.revision();
      this.context();
      this.surface();
      this.presented();
      this.preferenceOverride();
      this.layoutTargets();
      this.image();
      untracked(() => this.update());
    });
    const stops: (() => void)[] = [
      subscribeBrowserAuthRestored(() => {
        if (!this.request?.url) {
          this.failedIdentity = null;
          this.releaseImage();
          this.notify();
        }
      }),
      observeDocumentRootAttributes(
        document,
        ["data-theme", "data-theme-mode", "data-theme-background"],
        () => this.notify(),
      ),
    ];
    if (this.accessibility) {
      stops.push(
        listen(this.accessibility, "change", () => {
          this.releaseImage();
          this.notify();
        }),
      );
    }
    afterNextRender(() => this.notify());
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.fadeLayout?.disconnect();
      releasePhoto(this.request);
      this.request = null;
      this.markSurface(null);
    });
  }

  protected imageFailed(): void {
    this.failedIdentity = this.request?.identity ?? null;
    this.releaseImage();
    this.notify();
  }

  private notify(): void {
    this.revision.update((value) => value + 1);
  }

  private preference(): BackgroundPreference | undefined {
    const own = this.surface() === "preview" ? this.preferenceOverride() : undefined;
    return own ?? this.context()?.theme.settings.background;
  }

  private source(): BackgroundPreference["source"] | undefined {
    const context = this.context();
    const profileId = context?.gateway.snapshot.selfUser?.id;
    if (
      context &&
      profileId &&
      resolveProfileAppearancePrefs(context.gateway.connection.gatewayUrl, profileId) === null
    ) {
      // What is stored in this browser can be the choice of another user.
      return undefined;
    }
    return backgroundSourceForSurface(this.preference(), this.surface());
  }

  private identity(): string | null {
    const context = this.context();
    const source = this.source();
    return context &&
      (this.presented() || this.request?.url) &&
      !this.accessibility?.matches &&
      source?.kind === "custom"
      ? backgroundImageReadIdentity(context, source.assetId)
      : null;
  }

  private releaseImage(): void {
    const prior = this.request;
    this.request = null;
    this.image.set(undefined);
    if (prior?.url) {
      this.photoElement()?.nativeElement.removeAttribute("src");
      this.host().removeAttribute("data-painted");
      this.syncSurface();
    }
    releasePhoto(prior);
  }

  private retireChangedImage(): void {
    untracked(() => {
      const { request } = this;
      const context = this.context();
      if (
        request &&
        (request.context !== context ||
          request.client !== context?.gateway.snapshot.client ||
          request.identity !== this.identity())
      ) {
        this.releaseImage();
      }
    });
  }

  /** The page or pane around the background adapts its own colours to it. */
  private syncSurface(): void {
    const host = this.host();
    this.markSurface(
      host.isConnected && this.surface() !== "preview"
        ? host.closest<HTMLElement>(".new-session-page, .sidebar-region")
        : null,
    );
  }

  private markSurface(surface: HTMLElement | null): void {
    if (this.surfaceElement !== surface) {
      this.surfaceElement?.removeAttribute("data-background-custom");
      this.surfaceElement?.removeAttribute("data-background-painted");
      this.surfaceElement = surface;
    }
    surface?.toggleAttribute("data-background-custom", this.host().hasAttribute("data-custom"));
    surface?.toggleAttribute("data-background-painted", this.host().hasAttribute("data-painted"));
  }

  private opacity(kind: "theme" | "custom", fullBleed: boolean): number {
    const visibility = this.preference()?.visibility ?? 0;
    if (kind === "custom") {
      const light = this.context()?.theme.resolvedMode === "light";
      return this.opacityLimit * visibility * (light ? 0.65 : 1);
    }
    const pluginArtwork = document.documentElement.dataset["themeBackground"] === "plugin";
    return fullBleed && !pluginArtwork
      ? visibility * FULL_BLEED_MAX_OPACITY
      : Math.min(1, visibility / DEFAULT_BACKGROUND_PREFERENCE.visibility);
  }

  private update(): void {
    const host = this.host();
    const surface = this.surface();
    const source = this.source();
    const fullBleed = this.preference()?.presentation === "full-bleed";
    const visible = this.presented() && !this.accessibility?.matches;
    const custom = visible && source?.kind === "custom";
    if (custom && host.isConnected) {
      const key = backgroundPaletteKey(host);
      if (this.paletteKey !== key) {
        this.opacityLimit = readBackgroundOpacityLimit(host);
        this.paletteKey = key;
      }
    }
    const kind = visible && source && source.kind !== "none" ? source.kind : null;
    const artwork = kind && { kind, opacity: this.opacity(kind, fullBleed) };
    this.artwork.set(artwork);

    host.setAttribute("data-presentation", fullBleed ? "full-bleed" : "faded");
    host.setAttribute("data-surface", surface);
    host.toggleAttribute("data-custom", custom);
    this.retireChangedImage();
    host.toggleAttribute(
      "data-painted",
      artwork !== null &&
        artwork.opacity > 0 &&
        (artwork.kind === "theme" || this.image() !== undefined),
    );
    this.syncSurface();
    this.fadeLayout ??= createBackgroundFadeLayout(host);
    this.fadeLayout.update(
      (surface === "new-session" || surface === "preview") && kind !== null && !fullBleed,
      this.layoutTargets(),
    );
    this.loadImage(source);
  }

  private loadImage(source: BackgroundPreference["source"] | undefined): void {
    const host = this.host();
    const context = this.context();
    const identity = this.identity();
    if (this.failedIdentity !== identity) {
      this.failedIdentity = null;
    }
    if (
      !host.isConnected ||
      !context ||
      !identity ||
      this.failedIdentity === identity ||
      this.request ||
      source?.kind !== "custom"
    ) {
      return;
    }
    const shared = sharePhoto(context, identity);
    if (shared) {
      this.request = shared;
      this.image.set(shared.url ?? undefined);
      return;
    }
    const pending = requestPhoto(context, identity);
    this.request = pending;
    readBackgroundImage(context, source.assetId, {
      signal: pending.controller.signal,
      isCurrent: () => host.isConnected && this.request === pending,
    })
      .then((url) => {
        if (this.request !== pending || !host.isConnected || this.identity() !== identity) {
          URL.revokeObjectURL(url);
          return;
        }
        publishPhoto(pending, url);
        this.image.set(url);
      })
      // Without its picture a page is as usable as before.
      .catch(() => undefined);
  }
}
