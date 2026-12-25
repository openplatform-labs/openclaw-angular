import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { observeIntersection } from "../../../core/adapters/observers";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { pluginFallbackGradient, pluginMonogram } from "../state/presentation";

export type RegisterPluginIcon = (readId: () => string) => () => void;

type ImageState = { source: string | undefined; status: "loading" | "ready" | "failed" };
type ImageSource = () => string | undefined;

const imageState = (source: ImageSource) =>
  linkedSignal<string | undefined, ImageState>({
    source,
    computation: (url, previous) =>
      previous?.source === url && previous ? previous.value : { source: url, status: "loading" },
  });

/**
 * The picture of a plugin: its own, else that of its author, else its initials on a colour that
 * stays the same, or a plug with `neutralFallback`.
 *
 *     <app-plugin-art-tile [slug]="id" [name]="name" [iconUrl]="url" [registerIcon]="page.icons.register" />
 *
 * The page loads pictures only for tiles that are registered, which happens near the viewport.
 */
@Component({
  selector: "app-plugin-art-tile",
  imports: [IconDirective],
  template: `
    @for (url of [source()]; track url) {
      @if (url) {
        <img
          class="plugins-icon"
          alt=""
          loading="eager"
          decoding="async"
          [src]="url"
          [hidden]="pending()"
          (load)="settle(url, 'ready')"
          (error)="settle(url, 'failed')"
        />
      }
    }
    @if (fallback()) {
      @if (monogram() && !neutralFallback()) {
        <span>{{ monogram() }}</span>
      } @else {
        <svg [appIcon]="plug"></svg>
      }
    }
  `,
  styleUrl: "./styles/art-tile.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    "[class]": "classes()",
    "[attr.data-plugin-icon-id]": "slug()",
    "aria-hidden": "true",
    "[style.background]": "gradient()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginArtTile {
  readonly slug = input.required<string>();
  readonly name = input.required<string>();
  readonly iconUrl = input<string | null>();
  readonly authorIconUrl = input<string | null>();
  readonly loading = input(false, { transform: flag });
  readonly whiteBackground = input(false, { transform: flag });
  readonly neutralFallback = input(false, { transform: flag });
  readonly tileClass = input("plugins-tile");
  readonly registerIcon = input<RegisterPluginIcon>();
  /** The plugin's own picture is broken. */
  readonly iconError = output();

  private readonly packageImage = imageState(() => this.iconUrl() || undefined);
  private readonly authorImage = imageState(() => this.authorIconUrl() || undefined);
  private readonly usesPackage = computed(() => {
    const { source, status } = this.packageImage();
    return source !== undefined && status !== "failed";
  });
  private readonly image = computed(() =>
    this.usesPackage() ? this.packageImage() : this.authorImage(),
  );

  protected readonly plug = iconFor("plug");
  protected readonly source = computed(() => {
    const { source, status } = this.image();
    return status === "failed" ? undefined : source;
  });
  protected readonly pending = computed(() =>
    this.source() ? this.image().status === "loading" : this.loading(),
  );
  protected readonly fallback = computed(() => !this.source() && !this.pending());
  protected readonly monogram = computed(() => pluginMonogram(this.name()));
  protected readonly classes = computed(() => {
    const name = this.tileClass();
    return [
      name,
      this.fallback() && `${name}--fallback`,
      !this.fallback() && this.whiteBackground() && "plugins-tile--white",
      this.fallback() && this.neutralFallback() && "plugins-tile--neutral",
      this.pending() && "skeleton",
    ]
      .filter(Boolean)
      .join(" ");
  });
  protected readonly gradient = computed(() => {
    if (!this.fallback() || this.neutralFallback() || this.tileClass() !== "plugins-tile") {
      return null;
    }
    const [from, to] = pluginFallbackGradient(this.slug());
    return `linear-gradient(135deg, ${from}, ${to})`;
  });

  constructor() {
    const tile = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const register = this.registerIcon();
      if (!register) {
        return;
      }
      let release: (() => void) | undefined;
      const stop = untracked(() =>
        observeIntersection(
          [tile],
          (entries) => {
            if (!release && entries.some((entry) => entry.isIntersecting)) {
              release = register(this.slug);
              stop();
            }
          },
          { scrollMargin: "64px 0px" },
        ),
      );
      onCleanup(() => {
        stop();
        release?.();
      });
    });
  }

  protected settle(url: string, status: "ready" | "failed"): void {
    const own = this.usesPackage();
    const image = own ? this.packageImage : this.authorImage;
    if (image().source !== url) {
      return;
    }
    image.set({ source: url, status });
    if (status === "failed" && own) {
      this.iconError.emit();
    }
  }
}
