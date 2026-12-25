import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import {
  compareCloudProfiles,
  resolveCloudProfileIconData,
} from "@ui/components/cloud-profile-icon-data.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { machineShapeText } from "@ui/pages/new-session/cloud-target.ts";
import {
  cloudMachinesForOs,
  defaultCloudMachine,
  defaultCloudOs,
  type DraftCloudProfile,
} from "@ui/pages/new-session/discovery.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { CloudProfileIcon } from "../../../shared/session-actions/views/cloud-profile-icon";
import { CloudConfiguration } from "./cloud-configuration";
import { MenuItemIcon, SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type CloudProfileMenuItemsOptions = {
  readonly profiles: readonly DraftCloudProfile[];
  readonly selectedId: string;
  readonly selectedOs?: string;
  readonly selectedMachine?: string;
  readonly onSelectOs?: (osId: string) => void;
  readonly onSelectMachine?: (machineId: string) => void;
  readonly submitting: boolean;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly profileDisabledReason?: (profile: DraftCloudProfile) => string | undefined;
  readonly onSelect: (profileId: string, useDefaults?: boolean) => void;
};

/** One cloud profile, with its machines in a card beside it. */
@Component({
  selector: "app-cloud-profile-menu-item",
  imports: [
    CloudConfiguration,
    CloudProfileIcon,
    MenuItemIcon,
    SessionMenuItem,
    Tooltip,
    TranslatePipe,
  ],
  template: `
    <app-session-menu-item
      [item]="item()"
      [submitting]="params().submitting"
      [appTooltip]="hasSubmenu() ? configuration : null"
      [appTooltipOptions]="cardOptions()"
    >
      <app-cloud-profile-icon appMenuItemIcon [profile]="profile()" />
    </app-session-menu-item>
    <ng-template #configuration>
      <span hidden>{{
        "newSession.cloudWorkerProvider" | t: { provider: presentation().label }
      }}</span>
      <app-cloud-configuration
        [profile]="profile()"
        [machines]="machines()"
        [suggested]="!selected()"
        [selectedOs]="selected() ? osId() : ''"
        [selectedMachine]="selected() ? (machine()?.id ?? '') : ''"
        [submitting]="params().submitting"
        (selectOs)="chooseProfile(); params().onSelectOs?.($event)"
        (selectMachine)="chooseProfile(); params().onSelectMachine?.($event)"
      />
    </ng-template>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloudProfileMenuItem {
  readonly profile = input.required<DraftCloudProfile>();
  readonly params = input.required<CloudProfileMenuItemsOptions>();

  private readonly row = viewChild.required(SessionMenuItem);
  protected readonly selected = computed(() => this.params().selectedId === this.profile().id);
  protected readonly osId = computed(
    () =>
      (this.selected() ? this.params().selectedOs : undefined) || defaultCloudOs(this.profile()),
  );
  private readonly os = computed(() =>
    this.profile().operatingSystems?.find((option) => option.id === this.osId()),
  );
  protected readonly machines = computed(() => cloudMachinesForOs(this.profile(), this.osId()));
  protected readonly machine = computed(() => {
    const id = this.selected() ? this.params().selectedMachine : undefined;
    return (
      (id ? this.machines().find((option) => option.id === id) : undefined) ??
      defaultCloudMachine(this.profile(), this.osId())
    );
  });
  protected readonly presentation = computed(() => resolveCloudProfileIconData(this.profile()));
  private readonly disabledReason = computed(() =>
    this.params().profileDisabledReason?.(this.profile()),
  );
  protected readonly hasSubmenu = computed(
    () =>
      !this.params().disabled &&
      !this.disabledReason() &&
      ((this.profile().operatingSystems?.some((option) => !option.disabledReason) ?? false) ||
        this.machines().length > 0),
  );
  protected readonly item = computed((): SessionMenuItemData => {
    const params = this.params();
    const profile = this.profile();
    const selected = this.selected();
    const provider = this.presentation().label;
    const machine = this.machine();
    const reason = this.disabledReason();
    const inference =
      profile.inference === "worker" ? t("sessionsView.inferenceWorker") : undefined;
    return {
      value: `cloud:${profile.id}`,
      label: profile.id,
      hasSubmenu: this.hasSubmenu(),
      selectedSummary: selected
        ? [this.os()?.label, machine?.label, inference].filter(Boolean).join(" · ")
        : undefined,
      description: inference,
      accessibleProvider: provider,
      compact: true,
      trust: profile.trust,
      provider,
      platform: this.os()?.label,
      hardware: machine ? machineShapeText(machine) : undefined,
      hideDetails: !params.disabled && !reason,
      keepOpen: true,
      checked: selected,
      disabled: params.disabled || Boolean(reason),
      title:
        (params.disabled ? params.disabledReason : reason) ??
        t("newSession.cloudWorkerProvider", { provider }),
      onSelect: () => (selected ? params.onSelect(profile.id) : params.onSelect(profile.id, true)),
    };
  });
  private readonly descriptionTarget = () => this.row().element();
  protected readonly cardOptions = computed((): TooltipOptions => ({
    class: "new-session-page__environment-details new-session-page__cloud-config-card",
    placement: "right",
    openOnClick: true,
    disabled: !this.hasSubmenu(),
    descriptionTarget: this.descriptionTarget,
  }));

  protected chooseProfile(): void {
    if (!this.selected()) {
      this.params().onSelect(this.profile().id, true);
    }
  }
}

@Component({
  selector: "app-cloud-profile-menu-items",
  imports: [CloudProfileMenuItem],
  template: `
    @for (profile of profiles(); track profile.id) {
      <app-cloud-profile-menu-item [profile]="profile" [params]="params()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloudProfileMenuItems {
  readonly params = input.required<CloudProfileMenuItemsOptions>();
  protected readonly profiles = computed(() =>
    this.params().profiles.toSorted(compareCloudProfiles),
  );
}
