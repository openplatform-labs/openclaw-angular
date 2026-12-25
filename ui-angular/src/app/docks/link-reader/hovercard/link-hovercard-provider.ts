import {
  ApplicationRef,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import type {
  ControlUiLinkReaderDescriptor,
  ControlUiLinkReaderPreview,
} from "@openclaw-src/shared/control-ui-link-reader.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { ownsHoverPreview } from "@ui/components/link-reader-hovercard-registration.ts";
import type {
  HovercardProperties,
  LinkReaderHovercardProvider,
} from "@ui/components/link-reader-hovercard.types.ts";
import { EMPTY_LINK_READERS } from "@ui/components/link-reader-target.ts";
import { TitleTooltips } from "../../../shared/floating/title-tooltips";
import { drawPreviewsWith } from "./link-reader-preview-root";

const SCOPE = [
  "client",
  "readers",
  "claimedReaders",
  "pagePreviewContext",
  "agentId",
  "sessionKey",
] as const satisfies readonly (keyof HovercardProperties)[];

/**
 * Hands the element its properties. It is a custom element of ui/src, whose code loads when the
 * user points at the first link or focuses one. Call it in an injection context.
 */
export function connectLinkHovercards(values: () => HovercardProperties): void {
  const element = inject<ElementRef<LinkReaderHovercardProvider>>(ElementRef).nativeElement;
  const releases = [
    drawPreviewsWith(inject(ApplicationRef)),
    inject(TitleTooltips).registerLinkPreviews(ownsHoverPreview),
  ];
  inject(DestroyRef).onDestroy(() => releases.forEach((release) => release()));

  const assign = <K extends keyof HovercardProperties>(key: K, value: HovercardProperties[K]) => {
    if (!Object.is(element[key], value)) {
      Object.assign(element, { [key]: value });
    }
  };
  effect(() => {
    const next = values();
    untracked(() => {
      for (const key of SCOPE) {
        assign(key, next[key]);
      }
      // The element forgets them when one of the others changes.
      assign("previewSeeds", [...next.previewSeeds]);
    });
  });
}

/**
 * Gives the links in it a preview on hover and on focus: links that a reader knows, and other pages
 * with `pagePreviewContext`. A link belongs to the nearest of these elements around it, and the
 * shell has one around everything (`shell-link-previews.ts`). Use another one for an agent, a
 * session or previews that are already known:
 *
 *     <openclaw-link-reader-hovercard-provider [client]="client()" [readers]="readers()" …>
 */
@Directive({
  selector: "openclaw-link-reader-hovercard-provider:not([appShellLinks])",
  host: { "[style.display]": "'contents'" },
})
export class LinkHovercardProvider {
  readonly client = input.required<GatewayBrowserClient | null>();
  /** `availableLinkPreviewReaders(snapshot)` */
  readonly readers = input.required<readonly ControlUiLinkReaderDescriptor[]>();
  readonly agentId = input<string>();
  readonly sessionKey = input<string>();
  /** Shown at once, until the reader has answered. */
  readonly previewSeeds = input<readonly ControlUiLinkReaderPreview[]>([]);
  /** With it, links that no reader knows show the title and picture of their page. */
  readonly pagePreviewContext = input<ApplicationContext>();
  /** `availableLinkReaders(snapshot)`: links that must not be shown as a page. */
  readonly claimedReaders = input<readonly ControlUiLinkReaderDescriptor[]>(EMPTY_LINK_READERS);

  constructor() {
    connectLinkHovercards(() => ({
      client: this.client(),
      readers: this.readers(),
      claimedReaders: this.claimedReaders(),
      pagePreviewContext: this.pagePreviewContext(),
      agentId: this.agentId(),
      sessionKey: this.sessionKey(),
      previewSeeds: this.previewSeeds(),
    }));
  }
}
