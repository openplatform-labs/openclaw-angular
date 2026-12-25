import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { ArtifactsListResult } from "@openclaw/gateway-protocol/schema/artifacts";
import { resolveArtifactDownloadSource } from "@ui/api/artifact-download.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { buildManagedOutgoingImageVariantUrl } from "@ui/pages/chat/components/chat-message-local-media.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerActivityEnglish);

const SHOWN_IMAGES = 3;
const PREVIEW_WIDTH = 480;
/** Rows read this far below the visible area, so that the pictures are there in time. */
const PREFETCH_MARGIN = "0px 0px 240px 0px";

function managedRendition(artifactId: string, mimeType: string | undefined): boolean {
  return (
    artifactId.startsWith("artifact_managed_image_") &&
    mimeType?.split(";", 1)[0]?.trim().toLowerCase() !== "image/gif"
  );
}

function scrollRoot(element: Element): Element | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === "auto" || overflow === "scroll") {
      return node;
    }
  }
  return null;
}

/**
 * The first pictures that a session delivered. It reads once for the session it is created with,
 * so its parent creates it anew for another one.
 */
@Component({
  selector: "app-activity-session-images",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (slots().length > 0) {
      <span
        class="activity-feed__thumbs"
        role="group"
        [attr.aria-label]="'activityFeed.deliveredImages' | t"
        [attr.aria-busy]="busy()"
      >
        @for (id of slots(); track id) {
          <span class="activity-feed__thumb" [attr.data-failed]="failed().has(id) ? '' : null">
            @if (failed().has(id)) {
              <svg class="activity-feed__thumb-failed" [appIcon]="failedIcon"></svg>
            } @else if (urls().get(id); as url) {
              <img alt="" decoding="async" [src]="url" (error)="fail(id)" />
            }
          </span>
        }
      </span>
    }
  `,
  styleUrl: "../styles/images.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-feed__images" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitySessionImages {
  readonly sessionKey = input.required<string>();
  readonly agentId = input<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly abort = new AbortController();
  private readonly objectUrls: string[] = [];
  private started = false;
  private visible = false;

  protected readonly failedIcon = iconFor("image");
  /** The places of listed pictures stay through loading and failure, so the row never moves. */
  protected readonly slots = signal<readonly string[]>([]);
  protected readonly urls = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly failed = signal<ReadonlySet<string>>(new Set());

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const stopGateway = this.context.gateway.subscribe(() => this.start());
      const observer = this.watchVisibility();
      destroyRef.onDestroy(() => {
        stopGateway();
        observer?.disconnect();
        this.abort.abort();
        for (const url of this.objectUrls) {
          URL.revokeObjectURL(url);
        }
      });
    });
  }

  protected busy(): boolean {
    const urls = this.urls();
    const failed = this.failed();
    return this.slots().some((id) => !urls.has(id) && !failed.has(id));
  }

  protected fail(id: string): void {
    this.failed.update((current) => new Set(current).add(id));
  }

  private watchVisibility(): IntersectionObserver | undefined {
    const reveal = () => {
      this.visible = true;
      this.start();
    };
    if (typeof IntersectionObserver !== "function") {
      reveal();
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          reveal();
        }
      },
      { root: scrollRoot(this.host), rootMargin: PREFETCH_MARGIN },
    );
    observer.observe(this.host);
    return observer;
  }

  // Visible and connected are separate: a row first seen offline reads once the Gateway is back.
  private admittedClient(): GatewayBrowserClient | null {
    const { snapshot } = this.context.gateway;
    return snapshot.client &&
      snapshot.phase === "connected" &&
      canCallGatewayMethod(snapshot, "artifacts.list", "operator.read")
      ? snapshot.client
      : null;
  }

  private start(): void {
    const client =
      this.visible && !this.started && !this.abort.signal.aborted ? this.admittedClient() : null;
    if (!client) {
      return;
    }
    this.started = true;
    this.load(client).catch(() => {
      // A read that the connection dropped may run again.
      if (!this.abort.signal.aborted && this.context.gateway.snapshot.phase !== "connected") {
        this.started = false;
      }
    });
  }

  private async load(client: GatewayBrowserClient): Promise<void> {
    const { signal: aborted } = this.abort;
    const agentId = this.agentId();
    const scope = { sessionKey: this.sessionKey(), ...(agentId ? { agentId } : {}) };
    const listed = await client.request<ArtifactsListResult>(
      "artifacts.list",
      { ...scope, messageRole: "assistant", type: "image", limit: SHOWN_IMAGES },
      { signal: aborted },
    );
    if (aborted.aborted) {
      return;
    }
    const images = listed.artifacts
      .filter((artifact) => artifact.type === "image" && artifact.download.mode !== "unsupported")
      .slice(0, SHOWN_IMAGES);
    this.slots.set(images.map((artifact) => artifact.id));
    const { resourceBasePath } = this.context;
    const host = { connected: true, client, resourceBasePath };
    await Promise.all(
      images.map(async (artifact) => {
        const source = await resolveArtifactDownloadSource(
          host,
          { ...scope, artifactId: artifact.id, variant: "thumbnail", previewWidth: PREVIEW_WIDTH },
          aborted,
        ).catch(() => null);
        if (aborted.aborted) {
          return;
        }
        if (!source) {
          this.fail(artifact.id);
          return;
        }
        let { url } = source;
        if (source.blob) {
          url = URL.createObjectURL(source.blob);
          this.objectUrls.push(url);
        } else if (managedRendition(artifact.id, artifact.mimeType)) {
          // Managed pictures grant the original; the same ticket reads the small one.
          url = buildManagedOutgoingImageVariantUrl(
            source.url,
            "thumbnail",
            resourceBasePath,
            PREVIEW_WIDTH,
          );
        }
        this.urls.update((current) => new Map(current).set(artifact.id, url));
      }),
    );
  }
}
