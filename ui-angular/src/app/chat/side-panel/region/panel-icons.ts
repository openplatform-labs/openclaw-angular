import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { isQuestionThumbnail } from "@openclaw/gateway-protocol/question-media";
import { createLinkFaviconReader } from "@ui/pages/chat/link-favicon-cache.ts";
import { type CarbonIcon, IconDirective } from "../../../shared/carbon/icon.directive";
import type { IconData } from "../../../shared/ui/icons";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { REGION_CONTEXT, type RegionHostedTab } from "./region-context";

const isIcon = (value: unknown): value is CarbonIcon | IconData =>
  typeof value === "object" &&
  value !== null &&
  !(value instanceof Node) &&
  (("elem" in value && "attrs" in value) || ("attributes" in value && "children" in value));

/**
 * The icon of a tab that a panel publishes: its favicon, that of its address, or what the panel
 * says. Source: HostedPanelIcon.
 */
@Component({
  selector: "app-hosted-panel-icon",
  imports: [AttachmentFileIcon, IconDirective],
  template: `
    @if (favicon(); as src) {
      <img
        class="tabstrip-tab__favicon"
        width="16"
        height="16"
        decoding="async"
        alt=""
        [src]="src"
      />
    } @else if (icon(); as icon) {
      <svg [appIcon]="icon"></svg>
    } @else if (appImage(); as src) {
      <img class="mcp-app-icon" alt="" referrerpolicy="no-referrer" [src]="src" />
    } @else {
      @switch (tab().source?.kind) {
        @case ("file") {
          <app-attachment-file-icon [filename]="filename()" mode="preview-with-favicon" />
        }
        @case ("browse") {
          <svg [appIcon]="icons.folder"></svg>
        }
        @case ("app") {
          <svg [appIcon]="icons.puzzle"></svg>
        }
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostedPanelIcon {
  readonly tab = input.required<RegionHostedTab>();

  protected readonly icons = { folder: iconData.folder, puzzle: iconData.puzzle };
  private readonly fetchFavicon = inject(REGION_CONTEXT).fetchFavicon;
  private readonly settled = signal(0);
  private readonly favicons = createLinkFaviconReader(() => this.settled.update((n) => n + 1));

  protected readonly favicon = computed(() => {
    this.settled();
    const { favicon, url } = this.tab();
    if (favicon !== undefined) {
      return favicon;
    }
    const fetcher = this.fetchFavicon();
    const hostname = url ? URL.parse(url)?.hostname : "";
    return hostname && fetcher ? this.favicons.read(hostname, fetcher) : null;
  });
  protected readonly icon = computed(() => {
    const icon: unknown = this.tab().icon;
    return isIcon(icon) ? icon : null;
  });
  protected readonly filename = computed(() => {
    const { source } = this.tab();
    return source?.kind === "file" ? source.filename : "";
  });
  /** Only pictures that are part of the address, as the source allows them. */
  protected readonly appImage = computed(() => {
    const { source } = this.tab();
    return source?.kind === "app"
      ? source.icons.find((icon) => isQuestionThumbnail(icon.src))?.src
      : undefined;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.favicons.dispose());
  }
}
