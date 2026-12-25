import { inject } from "@angular/core";
import {
  providerDisplayLabel,
  type ProviderPresentation,
} from "@ui/components/provider-icon-data.ts";
import {
  type ModelCatalogClient,
  subscribeModelCatalogCache,
} from "@ui/lib/model-catalog-cache.ts";
import { readCachedProviderPresentation } from "@ui/lib/provider-presentation-cache.ts";
import {
  createSharedOwnerProjection,
  createSharedSourceProjection,
} from "@ui/lib/reactive/shared-owner-projection.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";

export type { ProviderPresentation };

type Gateway = {
  readonly snapshot: { readonly client: ModelCatalogClient | null };
  subscribe(notify: () => void): () => void;
};

const projectClient = createSharedOwnerProjection((gateway: Gateway) => gateway.snapshot.client);
const projectCatalog = createSharedSourceProjection<ModelCatalogClient, ModelCatalogClient>({
  read: (client) => client,
  subscribe: subscribeModelCatalogCache,
});

export type ProviderCatalog = {
  /** The name and the icon that the gateway configured for a provider. Tracked where it is read. */
  readonly presentation: (provider: string) => ProviderPresentation | undefined;
  readonly displayLabel: (provider: string) => string;
};

/** What the model catalog of the current connection knows about providers. */
export function injectProviderCatalog(): ProviderCatalog {
  const gateway = inject(APPLICATION_CONTEXT, { optional: true })?.gateway;
  const presentation = (provider: string) => {
    const client = gateway && projectClient(gateway).read();
    return client
      ? readCachedProviderPresentation(projectCatalog(client).read(), provider)
      : undefined;
  };
  return {
    presentation,
    displayLabel: (provider) => providerDisplayLabel(provider, presentation(provider)),
  };
}
