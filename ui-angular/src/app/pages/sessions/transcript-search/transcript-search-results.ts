import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { normalizeOptionalString } from "@openclaw/normalization-core/string-coerce";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationNavigationOptions } from "@ui/app/context.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatMs, formatRelativeTimestamp } from "@ui/lib/format.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { messageSearchDestination } from "@ui/lib/sessions/message-search-destination.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SessionsPageStore } from "../state";

registerSessionOrganizationEnglish();

/** The titles of the sessions by key, and those titles that more than one of them has. */
function nameSessions(sessions: readonly GatewaySessionRow[]) {
  const titles = new Map<string, string>();
  const keyByTitle = new Map<string, string>();
  const shared = new Set<string>();
  for (const row of sessions) {
    const title = [row.label, row.displayName, row.derivedTitle]
      .map(normalizeOptionalString)
      .find((name) => name && name !== row.key);
    if (!title) {
      continue;
    }
    titles.set(row.key, title);
    const other = keyByTitle.get(title);
    if (other && other !== row.key) {
      shared.add(title);
    } else {
      keyByTitle.set(title, row.key);
    }
  }
  return { titles, shared };
}

/** The messages that a transcript search found, each a link to its place in the chat. */
@Component({
  selector: "app-transcript-search-results",
  imports: [RetryAction, TranslatePipe],
  templateUrl: "./transcript-search-results.html",
  styleUrl: "./transcript-search-results.css",
  host: { role: "region", "[attr.aria-label]": "label()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptSearchResults {
  protected readonly store = inject(SessionsPageStore);
  protected readonly label = () => t("sessionsView.transcriptSearchTitle");
  protected readonly state = this.store.transcriptSearch;
  protected readonly found = computed(() => this.state().value);
  protected readonly pending = computed(() => this.state().status === "pending");
  protected readonly error = computed(() => {
    const { status, error } = this.state();
    return status === "failed" ? formatUiError(error) : null;
  });
  protected readonly hits = computed(() => {
    const found = this.found();
    const { titles, shared } = nameSessions(found?.sessions ?? []);
    const { agentId, mainKey } = this.store.navigation();
    return (found?.results ?? []).map((hit) => {
      const title = titles.get(hit.sessionKey) ?? hit.sessionKey;
      const time = hit.timestamp > 0 ? formatRelativeTimestamp(hit.timestamp) : t("common.na");
      return {
        target: messageSearchDestination(hit, {
          basePath: this.store.basePath,
          fallbackAgentId: agentId,
          mainKey,
        }),
        title,
        role: t(`sessionsView.${hit.role}`),
        time,
        date: hit.timestamp > 0 ? formatMs(hit.timestamp) : time,
        snippet: hit.snippet,
        // Only where the title does not tell which session it is.
        key: title !== hit.sessionKey && shared.has(title) ? hit.sessionKey : null,
      };
    });
  });

  protected open(event: MouseEvent, options: ApplicationNavigationOptions): void {
    handleNavigationClick(event, () => this.store.openTranscriptMessage(options));
  }
}
