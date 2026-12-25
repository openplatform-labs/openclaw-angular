import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { PluginDiscoveryDetailResult } from "@ui/lib/plugins/index.ts";
import { PluginAuthor, PluginOfficialBadge } from "../parts/plugin-card-parts";

export type PublisherIdentity = {
  name?: string;
  handle?: string;
  official?: boolean;
  /** An entry of the official catalog, whose publisher is not loaded yet. */
  catalogOfficial?: boolean;
};

/** Who published a plugin. The local files may know a name that the catalog does not. */
export function pluginPublisher(
  result: PluginDiscoveryDetailResult | null | undefined,
  localName?: string,
): PublisherIdentity {
  const author = result?.detail.author;
  return {
    name: author?.displayName ?? localName,
    handle: author?.handle ?? result?.plugin.catalog.author,
    official: author?.official === true,
  };
}

/** The line below the name. Draws nothing without a publisher. */
@Component({
  selector: "app-plugin-publisher",
  imports: [PluginAuthor, PluginOfficialBadge],
  template: `
    @if (shown()) {
      <div class="plugin-catalog-detail__publisher">
        @if (publisher().catalogOfficial) {
          <app-plugin-official-badge />
        }
        @if (publisher().name || publisher().handle) {
          <span class="plugin-catalog-detail__publisher-name">
            @if (publisher().name; as name) {
              <strong>{{ name }}</strong>
            } @else {
              <app-plugin-author [author]="publisher().handle" />
            }
            @if (publisher().official) {
              <app-plugin-official-badge />
            }
          </span>
        }
        @if (publisher().name) {
          <app-plugin-author [author]="publisher().handle" />
        }
      </div>
    }
  `,
  styles: `
    .plugin-catalog-detail__publisher {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin-top: 5px;
      color: var(--muted);
      font-size: 13.5px;
      line-height: 1.4;

      --plugin-author-size: inherit;
    }

    .plugin-catalog-detail__publisher-name {
      display: flex;
      gap: var(--space-1);
      align-items: center;
      max-width: 100%;
      color: var(--text-strong);

      > strong {
        min-width: 0;
        overflow: hidden;
        font-weight: 550;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPublisher {
  readonly publisher = input.required<PublisherIdentity>();
  protected readonly shown = computed(() => {
    const { name, handle, catalogOfficial } = this.publisher();
    return Boolean(name || handle || catalogOfficial);
  });
}
