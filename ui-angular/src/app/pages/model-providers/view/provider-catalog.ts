import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { SettingsSectionHeader } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { SearchField } from "../../../shared/ui/search-field";
import type { ModelProvidersView } from "../state/default-models";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { createProviderCatalog } from "../state/providers-view";

/** The providers that someone can sign in to or give a key. */
@Component({
  selector: "app-provider-catalog",
  imports: [
    Button,
    ProviderIcon,
    SearchField,
    SettingsEmpty,
    SettingsSectionHeader,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <app-settings-section-header
      [heading]="
        (first() ? 'modelProviders.catalog.firstTitle' : 'modelProviders.catalog.title') | t
      "
      [description]="
        first()
          ? ('modelProviders.catalog.firstDescription' | t)
          : ('modelProviders.catalog.description' | t: { agent: view().discovery.agentLabel })
      "
    >
      <button
        #discoverButton
        data-section-action
        data-models-login-discover
        appButton
        kind="ghost"
        type="button"
        [disabled]="view().discoverDisabled"
        (click)="discover()"
      >
        {{ "modelProviders.catalog.discover" | t }}
      </button>
    </app-settings-section-header>

    <app-search-field
      data-models-catalog-search
      size="lg"
      [label]="'modelProviders.search' | t"
      [query]="catalog.query()"
      (queryChange)="catalog.setQuery($event)"
    />

    @if (catalog.entries().length > 0) {
      <div class="grid">
        @for (entry of catalog.entries(); track entry.provider.id) {
          <article [attr.data-models-catalog-provider]="entry.provider.id">
            <span class="art"
              ><app-provider-icon [provider]="entry.provider.id" [size]="26"
            /></span>
            <div class="text">
              <h3>{{ entry.provider.label }}</h3>
              <p [attr.title]="entry.summary">{{ entry.summary }}</p>
            </div>
            <button
              appButton
              kind="tertiary"
              type="button"
              [disabled]="disabled()"
              [attr.aria-label]="
                'modelProviders.actionNamed'
                  | t
                    : {
                        action: ('modelProviders.catalog.connect' | t),
                        name: entry.provider.label,
                      }
              "
              (click)="page().connectCatalogProvider(entry.provider.id)"
            >
              {{ "modelProviders.catalog.connect" | t }}
            </button>
          </article>
        }
      </div>
    } @else if (view().loading) {
      <app-settings-skeleton [rows]="2" />
    } @else {
      <app-settings-empty live [message]="catalog.emptyText()" />
    }

    @if (catalog.canShowAll()) {
      <button
        appButton
        kind="ghost"
        type="button"
        class="model-providers__catalog-more"
        [attr.aria-expanded]="catalog.showAll()"
        (click)="catalog.toggleShowAll()"
      >
        {{
          catalog.showAll()
            ? ("modelProviders.catalog.showPopular" | t)
            : ("modelProviders.catalog.showAll" | t: { count: view().catalogProviders.length + "" })
        }}
      </button>
    }
  `,
  host: { class: "settings-section model-providers__catalog", "data-models-catalog": "" },
  styles: `
    app-search-field {
      margin-block-end: var(--space-2);
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 28px;
    }

    article {
      display: flex;
      gap: 14px;
      align-items: center;
      min-width: 0;
      padding: 10px 12px;
      border-radius: 14px;

      &:hover {
        background: var(--surface-hover);
      }
    }

    .art {
      display: grid;
      flex: none;
      place-items: center;
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: var(--card);
      box-shadow: inset 0 0 0 1px var(--border);
    }

    .text {
      display: grid;
      flex: 1 1 0;
      gap: 1px;
      min-width: 0;
    }

    h3,
    p {
      overflow: hidden;
      margin: 0;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    h3 {
      color: var(--text-strong);
      font-size: var(--control-ui-text-md);
      font-weight: 550;
    }

    p {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
    }

    .model-providers__catalog-more {
      justify-self: center;
      align-self: center;
      margin-block-start: var(--space-3);
    }

    @media (max-width: 1100px) {
      .grid {
        column-gap: 20px;
      }
    }

    @media (max-width: 900px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
        row-gap: 2px;
      }
    }

    @media (max-width: 640px) {
      article {
        gap: 12px;
        margin-inline: -8px;
        padding: 9px 8px;
      }
    }

    @media (forced-colors: active) {
      .art {
        border: 1px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderCatalog {
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();
  /** No provider works yet, so this is the first thing to do. */
  readonly first = input.required<boolean>();
  readonly connected = input.required<ReadonlySet<string>>();
  readonly disabled = input.required<boolean>();

  protected readonly catalog = createProviderCatalog(() => ({
    providers: this.view().catalogProviders,
    connected: this.connected(),
    first: this.first(),
    providerQuery: this.view().providerQuery,
  }));

  private readonly search = viewChild.required(SearchField);
  private readonly searchHost = viewChild.required<unknown, ElementRef<HTMLElement>>(SearchField, {
    read: ElementRef,
  });
  private readonly discoverButton = viewChild.required<unknown, ElementRef<HTMLButtonElement>>(
    "discoverButton",
    { read: ElementRef },
  );
  /** The button is off while the discovery is open, so its dialog cannot give the focus back. */
  private returnsFocus = false;

  constructor() {
    afterRenderEffect(() => {
      if (this.view().discoverDisabled) return;
      const button = this.discoverButton().nativeElement;
      const { activeElement, body } = button.ownerDocument;
      if (this.returnsFocus && (!activeElement || activeElement === body)) {
        untracked(() => focusProgrammatically(button));
      }
      this.returnsFocus = false;
    });
    afterNextRender(() =>
      this.view().catalogSearchRef({
        focus: (options) => this.search().focus(options),
        scrollIntoView: (options) => this.searchHost().nativeElement.scrollIntoView(options),
      }),
    );
  }
  protected discover(): void {
    this.returnsFocus = true;
    this.page().discover();
  }
}
