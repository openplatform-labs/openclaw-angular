import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { isComposingKeyboardEvent, recordCompositionEnd } from "@ui/lib/ime.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsStatus,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { MAX_SEARCH_QUERY_CODE_POINTS, SearchPageStore } from "../state/search-page.store";

const OUTCOMES = {
  pending: { kind: "muted", label: "searchPage.testing" },
  ok: { kind: "ok", label: "searchPage.success" },
  error: { kind: "danger", label: "searchPage.testFailed" },
  "no-result": { kind: "muted", label: "searchPage.testNoResult" },
  untested: { kind: "muted", label: "searchPage.untested" },
} as const satisfies Record<string, { kind: SettingsStatusKind; label: string }>;

/** Tries the search. It says whether it works and how fast, but never shows what was found. */
@Component({
  selector: "app-search-health",
  imports: [Button, SettingsNavRow, SettingsRow, SettingsSection, SettingsStatus, TranslatePipe],
  template: `
    @if (store.canTestHere() || store.canTestInChat()) {
      <app-settings-section
        [heading]="'searchPage.health' | t"
        [description]="store.canTestHere() ? ('searchPage.untestedHint' | t) : undefined"
      >
        @if (store.canTestHere()) {
          <app-settings-row
            setting="search.testQuery"
            class="search-query"
            [label]="'searchPage.query' | t"
          >
            <span data-row-description class="search-query__error" [id]="errorId" role="alert">{{
              store.queryTooLong() ? ("searchPage.queryTooLong" | t: { limit: limit }) : ""
            }}</span>
            <input
              #query
              class="settings-input"
              autocomplete="off"
              [attr.aria-label]="'searchPage.query' | t"
              [attr.aria-invalid]="store.queryTooLong() ? 'true' : null"
              [attr.aria-describedby]="store.queryTooLong() ? errorId : null"
              [value]="store.query()"
              [placeholder]="'searchPage.queryPlaceholder' | t"
              (input)="store.setQuery(query.value)"
              (compositionend)="recordCompositionEnd($event)"
              (keydown.enter)="submit($event)"
            />
          </app-settings-row>
          <app-settings-row info>
            <app-settings-status
              data-row-label
              class="search-test-status"
              role="status"
              [kind]="outcome().kind"
              [label]="outcome().label | t"
            />
            <ng-container data-row-description>{{ detail() }}</ng-container>
            <button
              appButton
              type="button"
              kind="tertiary"
              class="search-test-button"
              [busy]="store.testing()"
              [disabled]="!store.testing() && store.testDisabled()"
              (click)="store.test()"
            >
              @if (store.status()?.testProvider; as provider) {
                {{ "searchPage.testProvider" | t: { provider: provider.label } }}
              } @else {
                {{ "searchPage.test" | t }}
              }
            </button>
          </app-settings-row>
        }
        @if (store.canTestInChat()) {
          <button
            appSettingsNavRow
            info
            [label]="'searchPage.testInChat' | t"
            [description]="'searchPage.testInChatHint' | t"
            (navigate)="store.openChat()"
          ></button>
        }
      </app-settings-section>
    }
  `,
  styleUrls: ["../../../shared/config-form/styles/field.css", "../search.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchHealth {
  protected readonly store = inject(SearchPageStore);
  protected readonly errorId = "search-query-length-error";
  protected readonly limit = String(MAX_SEARCH_QUERY_CODE_POINTS);
  protected readonly recordCompositionEnd = recordCompositionEnd;

  protected readonly outcome = computed(() => {
    const outcome = this.store.outcome();
    return OUTCOMES[outcome === "pending" ? outcome : (outcome?.status ?? "untested")];
  });
  /** What will be tested, and after a test who answered and how fast. */
  protected readonly detail = computed(() => {
    getLocale();
    const outcome = this.store.outcome();
    if (!outcome || outcome === "pending" || outcome.status === "no-result") {
      const status = this.store.status();
      return status?.testProvider?.label ?? status?.route.label ?? "";
    }
    if (
      outcome.status === "ok" &&
      !outcome.content &&
      !outcome.results?.length &&
      !outcome.citations?.length
    ) {
      return t("searchPage.noResults");
    }
    const provider = this.store.providers().find(({ id }) => id === outcome.provider);
    return [
      provider?.label ?? outcome.provider,
      t("searchPage.duration", { ms: String(outcome.latencyMs) }),
      ...(outcome.cached ? [t("searchPage.cached")] : []),
    ].join(" · ");
  });

  /** Enter also ends the input of a word in Japanese or Chinese, which is no request to search. */
  protected submit(event: Event): void {
    if (event instanceof KeyboardEvent && !isComposingKeyboardEvent(event)) {
      void this.store.test();
    }
  }
}
