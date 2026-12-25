import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { createSettingsTargetId } from "../../../core/adapters/settings-target";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { ProviderUsagePanel } from "../../../shared/model/provider-usage-panel";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { ProviderProfilesView } from "../accounts/provider-profiles";
import type { ModelProvidersView } from "../state/default-models";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { createProviderRow } from "../state/provider-row";
import { ProbeReport } from "./probe-report";
import { ProviderActions } from "./provider-actions";
import { ProviderKeyForm } from "./provider-key-form";
import { ProviderMessage } from "./provider-message";

/** A provider that works. The line opens its accounts, limits and actions. */
@Component({
  selector: "li[appConnectedProvider]",
  imports: [
    Button,
    IconDirective,
    NgTemplateOutlet,
    ProbeReport,
    ProviderActions,
    ProviderIcon,
    ProviderKeyForm,
    ProviderMessage,
    ProviderProfilesView,
    ProviderUsagePanel,
    SettingsStatus,
    TranslatePipe,
  ],
  templateUrl: "./connected-provider.html",
  styleUrl: "./provider-row.css",
  host: {
    class: "provider-row model-providers__row",
    "[class.provider-row--open]": "row.open()",
    "[attr.id]": "'providers.' + card().id",
    "[attr.data-provider-id]": "card().id",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectedProvider {
  readonly card = input.required<ModelProviderCard>();
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();

  protected readonly chevronDown = chevronDown;

  private readonly target = createSettingsTargetId();
  protected readonly row = createProviderRow({
    card: this.card,
    props: this.view,
    canConnect: (card) => this.page().canConnect(card),
    revealOrder: () => this.target() === `modelProviders.profileOrder.${this.card().id}`,
  });
  protected readonly detailId = computed(
    () => `provider-detail-${this.card().id.replace(/[^a-z0-9-]/giu, "-")}`,
  );
  protected readonly meta = computed(() =>
    [this.row.credential(), this.row.plan(), this.row.models()].filter(Boolean).join(" · "),
  );

  /** While the config is written, accounts cannot change either. */
  protected readonly accounts = computed(() => {
    const view = this.view();
    return { ...view, canMutate: view.canMutate && !view.configBusy };
  });

  private readonly summary = viewChild.required<ElementRef<HTMLButtonElement>>("summary");

  protected focusSummary(): void {
    this.summary().nativeElement.focus();
  }
}
