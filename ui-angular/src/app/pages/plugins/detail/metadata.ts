import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import type { PluginDiscoveryDetailResult, PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { MiddleTruncated, splitEnd, splitTail } from "../../../shared/ui/middle-truncated";
import { PackageMetadata } from "./package-metadata";

registerEnglishCatalog(registerPluginManagementEnglish);

function webUrl(value: string | undefined): URL | null {
  const url = value ? URL.parse(value) : null;
  return url && /^https?:$/u.test(url.protocol) && !url.username && !url.password ? url : null;
}

/** Keeps the last part of the address, or its end when that part alone would not fit. */
function splitAddress(value: string) {
  const parts = splitTail(value);
  return parts.tail.length > 24 ? splitEnd(value, 16) : parts;
}

const withoutSlash = (path: string) => path.replace(/\/$/u, "");

/** A repository is an address or, on GitHub, just "owner/name". */
function repositoryLink(value: string | undefined) {
  const url = webUrl(
    value && /^[\w.-]+\/[\w.-]+$/u.test(value)
      ? `https://github.com/${value}`
      : value?.replace(/^git\+/u, ""),
  );
  if (!url) {
    return null;
  }
  const github = url.hostname === "github.com";
  const [owner, repository] = url.pathname.split("/").filter(Boolean);
  if (github && owner && repository) {
    const name = `${owner}/${repository.replace(/\.git$/u, "")}`;
    return { href: `https://github.com/${name}`, github, name: splitAddress(name) };
  }
  const name = url.hostname + withoutSlash(url.pathname);
  return { href: url.href, github, name: splitAddress(name) };
}

function documentationLink(value: string | undefined) {
  const url = webUrl(value);
  return url && { href: url.href, name: splitAddress(url.hostname + withoutSlash(url.pathname)) };
}

/** The facts about a plugin, from the catalog and from its files on this gateway. */
@Component({
  selector: "app-plugin-metadata",
  imports: [IconDirective, MiddleTruncated, PackageMetadata, TranslatePipe],
  template: `
    <app-package-metadata
      [loading]="loading()"
      [security]="result()?.detail?.security"
      [version]="installedVersion() ?? catalog()?.latestVersion"
      [installed]="!!installedVersion()"
      [updatedAt]="result()?.detail?.updatedAt"
      [createdAt]="result()?.detail?.createdAt"
      [downloads]="catalog()?.downloads"
      [categories]="catalog()?.categories"
    >
      @if (repository(); as link) {
        <div class="plugin-metadata__wide">
          <dt>{{ "pluginsPage.detailRepository" | t }}</dt>
          <dd>
            <a
              class="plugin-metadata__link plugin-metadata__repository"
              [href]="link.href"
              [target]="target"
              [rel]="rel"
            >
              @if (link.github) {
                <svg [appIcon]="icons.github"></svg>
              }
              <app-middle-truncated [head]="link.name.head" [tail]="link.name.tail" />
              <svg class="external" [appIcon]="icons.external"></svg>
            </a>
          </dd>
        </div>
      }
      @if (documentation(); as link) {
        <div class="plugin-metadata__wide">
          <dt>{{ "pluginsPage.detailDocumentation" | t }}</dt>
          <dd>
            <a class="plugin-metadata__link" [href]="link.href" [target]="target" [rel]="rel">
              <app-middle-truncated [head]="link.name.head" [tail]="link.name.tail" />
              <svg class="external" [appIcon]="icons.external"></svg>
            </a>
          </dd>
        </div>
      }
    </app-package-metadata>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginMetadata {
  readonly result = input<PluginDiscoveryDetailResult | null>();
  readonly installedVersion = input<string>();
  readonly local = input<PluginsInspectResult["overview"]>();
  readonly loading = input(false, { transform: flag });

  protected readonly icons = { github: iconFor("github"), external: iconFor("arrowUpRight") };
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
  protected readonly catalog = computed(() => this.result()?.plugin.catalog);
  protected readonly repository = computed(() => {
    const detail = this.result()?.detail;
    return repositoryLink(
      this.local()?.repositoryUrl ?? detail?.repositoryUrl ?? detail?.verification?.sourceRepo,
    );
  });
  protected readonly documentation = computed(() =>
    documentationLink(this.local()?.documentationUrl ?? this.result()?.detail.documentationUrl),
  );
}
