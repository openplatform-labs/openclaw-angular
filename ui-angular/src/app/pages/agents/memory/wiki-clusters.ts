import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsEmpty, SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import {
  cardGist,
  cardStatus,
  describeCard,
  opensDirectly,
  type WikiCard,
  type WikiCluster,
  type WikiResult,
} from "./wiki-text";

/** What is known about one chat or page, without its text. */
@Component({
  selector: "app-wiki-card-detail",
  imports: [Button],
  template: `
    @let detail = this.detail();
    <p class="meta">{{ detail.metadata }}</p>
    @for (list of detail.lists; track list.label) {
      <div>
        <strong class="heading">{{ list.label }}</strong>
        <ul>
          @for (entry of list.entries; track $index) {
            <li>{{ entry }}</li>
          }
        </ul>
      </div>
    }
    @if (detail.preferences) {
      <p>{{ detail.preferences }}</p>
    }
    <div>
      <strong class="heading">{{ detail.heading }}</strong>
      @for (fact of detail.facts; track fact.label) {
        <p>
          <strong>{{ fact.label }}</strong> {{ fact.value }}
        </p>
      }
    </div>
    <div>
      <button appButton type="button" kind="tertiary" (click)="openPage.emit()">
        {{ detail.openLabel }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-width: 0;
      padding: 0 16px var(--space-3);
      font-size: var(--control-ui-text-sm);
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    p,
    ul {
      margin: 0;
    }

    ul {
      padding-inline-start: 1.2em;
      list-style: disc;
    }

    .meta,
    strong {
      color: var(--muted);
    }

    strong {
      font-weight: 600;
    }

    .heading {
      display: block;
      margin-bottom: 2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WikiCardDetails {
  readonly card = input.required<WikiCard>();
  readonly openPage = output();
  protected readonly detail = computed(() => describeCard(this.card()));
}

/**
 * Chats or pages under their topics. There can be thousands, so a row is plain markup in the look of
 * a settings row, and the browser leaves out the topics that are not in view.
 */
@Component({
  selector: "app-wiki-clusters",
  imports: [IconDirective, SettingsEmpty, SettingsStatus, WikiCardDetails],
  template: `
    @let result = this.result();
    @if (result.clusters.length === 0) {
      <app-settings-empty [message]="result.empty.message">
        @if (result.empty.hint; as hint) {
          <span class="meta hint">{{ hint }}</span>
        }
      </app-settings-empty>
    } @else {
      @if (result.totals; as totals) {
        <p class="meta">{{ totals }}</p>
      }
      @if (result.bounded; as bounded) {
        <p class="meta">{{ bounded }}</p>
      }
      @for (cluster of result.clusters; track cluster.key) {
        <section [style.contain-intrinsic-block-size]="'auto ' + heightOf(cluster) + 'px'">
          <h3>{{ cluster.heading }}</h3>
          @if (cluster.note; as note) {
            <p class="meta">{{ note }}</p>
          }
          @for (card of cluster.cards; track card.item.pagePath) {
            @let path = card.item.pagePath;
            @let direct = opensDirectly(card);
            @let expanded = !direct && isExpanded()(path);
            <article
              [attr.data-import-page]="card.kind === 'insights' ? path : null"
              [attr.data-wiki-page]="card.kind === 'wiki' ? path : null"
            >
              <button
                type="button"
                data-settings-info
                class="settings-row settings-row--nav"
                [attr.aria-expanded]="direct ? null : expanded"
                (click)="direct ? openPage.emit(path) : toggle.emit(path)"
              >
                <span class="settings-row__text">
                  <span class="settings-row__title">{{ card.item.title }}</span>
                  @if (cardGist(card); as gist) {
                    <span class="settings-row__desc" [class.gist]="!expanded">{{ gist }}</span>
                  }
                </span>
                <span class="settings-row__control">
                  @if (cardStatus(card); as status) {
                    <app-settings-status [kind]="status.kind" [label]="status.label" />
                  }
                  <span class="settings-row__chevron"><svg [appIcon]="chevron"></svg></span>
                </span>
              </button>
              @if (expanded) {
                <app-wiki-card-detail [card]="card" (openPage)="openPage.emit(path)" />
              }
            </article>
          }
        </section>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      min-width: 0;
    }

    section {
      min-width: 0;
      content-visibility: auto;
    }

    section + section {
      margin-top: var(--space-3);
    }

    h3 {
      margin: 0;
      padding: var(--space-1) 16px;
      color: var(--text);
      font-size: var(--control-ui-text-sm);
      font-weight: 600;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .meta {
      margin: 2px 0 0;
      padding: 0 16px var(--space-1);
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .hint {
      display: block;
    }

    .gist {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }

    button {
      width: 100%;
    }

    [aria-expanded] .settings-row__chevron svg {
      transition: rotate 140ms ease;
    }

    [aria-expanded="true"] .settings-row__chevron svg {
      rotate: 90deg;
    }

    @media (prefers-reduced-motion: reduce) {
      [aria-expanded] .settings-row__chevron svg {
        transition: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WikiClusters {
  readonly result = input.required<WikiResult>();
  readonly isExpanded = input.required<(path: string) => boolean>();
  readonly toggle = output<string>();
  readonly openPage = output<string>();

  protected readonly chevron = chevronRight;
  protected readonly cardGist = cardGist;
  protected readonly cardStatus = cardStatus;
  protected readonly opensDirectly = opensDirectly;

  /** About a heading and a row with one line of text per card, until the browser knows it. */
  protected heightOf({ cards }: WikiCluster): number {
    return 32 + cards.length * 60;
  }
}
