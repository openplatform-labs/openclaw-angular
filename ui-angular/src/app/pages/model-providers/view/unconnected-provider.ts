import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import type { ModelProvidersView } from "../state/default-models";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { createProviderRow, unconnectedSummary } from "../state/provider-row";
import { ProviderActions } from "./provider-actions";
import { ProviderKeyForm } from "./provider-key-form";
import { ProviderMessage } from "./provider-message";

/** A provider that the gateway knows and nobody signed in to. */
@Component({
  selector: "li[appUnconnectedProvider]",
  imports: [ProviderActions, ProviderIcon, ProviderKeyForm, ProviderMessage, SettingsStatus],
  template: `
    <div class="provider-row__summary model-providers__head">
      <app-provider-icon
        class="provider-row__icon"
        [provider]="card().id"
        [presentation]="card()"
        [size]="22"
      />
      <span class="provider-row__identity">
        <span class="provider-row__name">{{ row.name() }}</span>
        <span class="provider-row__meta">
          @if (summary().status; as status) {
            <app-settings-status
              [kind]="status.kind"
              [label]="status.label"
              [attr.title]="status.detail"
            />
          } @else {
            {{ summary().text }}
          }
        </span>
      </span>
      <app-provider-actions class="provider-row__footer" [row]="row" [provider]="card().id" />
    </div>
    @if (row.keyEditor.open()) {
      <app-provider-key-form
        [row]="row"
        [inputId]="inputId()"
        [draft]="view().keyDraft"
        (draftChange)="view().onKeyDraftChange($event)"
        (cancelled)="actions().focusKeyAction()"
      />
    }
    @if (row.message(); as message) {
      <app-provider-message [message]="message" />
    }
  `,
  styleUrl: "./provider-row.css",
  host: {
    class: "provider-row provider-row--quiet model-providers__row",
    "[attr.id]": "'providers.' + card().id",
    "[attr.data-provider-id]": "card().id",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnconnectedProvider {
  readonly card = input.required<ModelProviderCard>();
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();

  protected readonly row = createProviderRow({
    card: this.card,
    props: this.view,
    canConnect: (card) => this.page().canConnect(card),
  });
  protected readonly summary = computed(() => unconnectedSummary(this.card()));
  protected readonly inputId = computed(
    () => `provider-key-${this.card().id.replace(/[^a-z0-9-]/giu, "-")}`,
  );
  protected readonly actions = viewChild.required(ProviderActions);
}
