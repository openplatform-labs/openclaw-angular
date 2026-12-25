import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { ChannelsProps } from "../state/channel-props";
import {
  channelAccounts,
  channelAccountTitle,
  channelIssues,
  channelLastError,
  failedProbeDetail,
} from "./detail-data";

/** What is wrong with a channel: what its checks found, or else its last error. */
@Component({
  selector: "app-channel-problem",
  imports: [InlineAlert],
  template: `
    @if (issues().length > 0) {
      <app-inline-alert tone="danger" role="note">
        @for (issue of issues(); track $index) {
          <div class="channels-detail__issue">
            @if (issue.account; as account) {
              <strong>{{ account }}</strong>
            }
            <div>{{ issue.message }}</div>
            @if (issue.fix; as fix) {
              <div>{{ fix }}</div>
            }
          </div>
        }
      </app-inline-alert>
    } @else if (failure(); as failure) {
      <app-inline-alert tone="danger" role="alert" [heading]="failure.title">{{
        failure.message
      }}</app-inline-alert>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .channels-detail__issue + .channels-detail__issue {
      margin-block-start: var(--space-2);
    }

    strong {
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelProblem {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly issues = computed(() =>
    channelIssues(this.channelId(), this.view()).map((issue) => ({
      account: this.accountLabel(issue.accountId),
      message: formatUiExternalText(issue.message),
      fix: issue.fix ? formatUiExternalText(issue.fix) : null,
    })),
  );
  protected readonly failure = computed(() => {
    const id = this.channelId();
    const view = this.view();
    const readError = view.channels.channelsError;
    if (readError) return { title: "", message: formatUiError(readError) };
    const lastError = channelLastError(id, view);
    if (lastError) return { title: "", message: formatUiError(lastError) };
    const probe = failedProbeDetail(id, view);
    return probe === null ? null : { title: t("common.probeFailed"), message: probe };
  });

  private readonly accounts = computed(() => channelAccounts(this.channelId(), this.view()));

  /** Nothing for the only account. Accounts with the same name are told apart by their ids. */
  private accountLabel(accountId: string): string | null {
    const accounts = this.accounts();
    const account = accounts.find((row) => row.accountId === accountId);
    if (!account) return formatUiExternalText(accountId);
    if (accounts.length === 1) return null;
    const title = channelAccountTitle(this.channelId(), account);
    const ambiguous =
      title !== accountId &&
      accounts.some(
        (other) =>
          other.accountId !== accountId && channelAccountTitle(this.channelId(), other) === title,
      );
    return formatUiExternalText(ambiguous ? `${title} · ${accountId}` : title);
  }
}
