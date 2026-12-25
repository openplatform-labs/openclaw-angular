import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { hasOperatorPairingAccess } from "@ui/app/operator-access.ts";
import { resolveCloudProfileIconData } from "@ui/components/cloud-profile-icon-data.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { UserFacingError } from "@ui/lib/format-error.ts";
import { prettifyPlatform } from "@ui/lib/platform-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { DevicePlacementOption } from "@ui/pages/new-session/device-placement.ts";
import {
  environmentCloudDisabledReason,
  environmentPlacementRuntime,
} from "@ui/pages/new-session/hosted-environments.ts";
import { environmentCapabilityLabels } from "@ui/pages/new-session/place-facts.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { CloudProfileIcon } from "../../../shared/session-actions/views/cloud-profile-icon";
import { HeaderSearch, HeaderSearchField } from "../../../shared/ui/header-search";
import { iconFor } from "../../../shared/ui/icons";
import { injectPickerNavigation } from "../places/picker-navigation";
import { createReadState } from "../places/read-state";
import {
  CloudProfileMenuItems,
  type CloudProfileMenuItemsOptions,
} from "./cloud-profile-menu-items";
import { EnvironmentHeading } from "./environment-heading";
import { devicePoolIcon, EnvironmentDeviceIcon } from "./picker-icons";
import { PickerOption } from "./picker-option.directive";
import { PickerScroll } from "./picker-scroll.directive";
import { PickerSearch } from "./picker-search.directive";
import { PickerSkeleton } from "./picker-skeleton";
import { MenuItemIcon, SessionMenuItem, type SessionMenuItemData } from "./session-menu-item";
import { createSuggestedAdoption } from "./suggested-adoption";
import type { WhereState } from "./where-chip";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const fold = (text: string) => text.toLocaleLowerCase().normalize("NFC");

/** The panel of the environment picker. */
@Component({
  selector: "app-where-picker-content",
  imports: [
    CloudProfileIcon,
    CloudProfileMenuItems,
    EnvironmentDeviceIcon,
    EnvironmentHeading,
    HeaderSearch,
    HeaderSearchField,
    IconDirective,
    MenuHeading,
    MenuItemIcon,
    PickerOption,
    PickerScroll,
    PickerSearch,
    PickerSkeleton,
    SessionMenuItem,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./where-picker-content.html",
  styleUrl: "./styles/environment-picker.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-page__environment-layout new-session-page__picker-navigation" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WherePickerContent {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly state = input.required<WhereState>();

  private readonly navigation = injectPickerNavigation();
  private readonly adoption = createSuggestedAdoption(() => this.params().place);
  private readonly profilesRead = createReadState(() => this.params().gateway.cloudProfilesRead);
  private readonly inventoryRead = createReadState(() => this.params().gateway.inventory.read);

  protected readonly icons = {
    check: iconFor("check"),
    cloud: iconFor("cloud"),
    home: iconFor("home"),
    info: iconFor("info"),
    pool: devicePoolIcon,
  };
  protected readonly autoCardOptions: TooltipOptions = {
    class: "new-session-page__environment-details",
    placement: "right-start",
    describe: false,
  };
  protected readonly open = computed(() => this.params().place.browser.popoverOpen("where"));
  protected readonly profilesPending = computed(() => this.profilesRead().kind === "pending");
  protected readonly inventoryPending = computed(() => this.inventoryRead().kind === "pending");

  protected readonly view = computed(() => {
    const { gateway, pendingPlacement, place, submitting } = this.params();
    const state = this.state();
    const { modelControl } = place;
    const isAdmin = place.isAdmin();
    const canWrite = place.canWrite();
    const query = fold(place.browser.environmentQuery.trim());
    const matches = (...values: (string | undefined)[]) =>
      values.some((value) => value !== undefined && fold(value).includes(query));
    const devices = state.devices
      .filter((device) =>
        matches(
          t("newSession.device"),
          t("newSession.yourDevices"),
          device.label,
          device.deviceId,
          ...device.facts,
        ),
      )
      .toSorted((a, b) => Number(b.listedFirst) - Number(a.listedFirst));
    const cloudProfiles = state.cloudProfiles.filter((profile) =>
      matches(
        t("newSession.cloud"),
        profile.id,
        profile.providerId,
        profile.providerDisplayId,
        resolveCloudProfileIconData(profile).label,
        profile.trust === "disposable"
          ? t("newSession.environmentDisposable")
          : profile.trust === "persistent"
            ? t("newSession.environmentPersistent")
            : undefined,
      ),
    );
    const suggestion = gateway.suggestedProfile;
    const selectedCloudId = place.cloudProfileId;
    return {
      isAdmin,
      canWrite,
      busy: submitting || place.suggestedCloudProfile.pending || pendingPlacement,
      localName: gateway.gatewayName.trim() || t("newSession.local"),
      showLocal: matches(t("newSession.local"), t("newSession.gatewayHost"), gateway.gatewayName),
      devices,
      hosted: modelControl
        .hostedEnvironments()
        .filter((entry) => matches(entry.label, entry.id, t("newSession.hosted"))),
      hostedLoading: modelControl.hostedEnvironmentsLoading(),
      showHostedSetup: matches("OpenAI Agents API", t("newSession.hosted")),
      cloudProfiles,
      suggestion,
      showSuggestion:
        isAdmin &&
        state.cloudProfiles.length === 0 &&
        suggestion !== undefined &&
        matches(
          t("newSession.cloud"),
          suggestion.providerId,
          suggestion.providerDisplayId,
          resolveCloudProfileIconData(suggestion).label,
        ),
      showMissingCloud:
        canWrite &&
        Boolean(selectedCloudId) &&
        !state.cloudProfiles.some((profile) => profile.id === selectedCloudId) &&
        matches(t("newSession.cloud"), selectedCloudId),
      showAuto:
        state.devices.length > 1 &&
        (devices.length > 0 ||
          matches(t("newSession.autoDeviceChoose"), t("newSession.autoDevice"))),
      autoHelp:
        state.autoDeviceDisabledReason ??
        t(
          modelControl.autoPlacementSelectionMode(environmentPlacementRuntime(modelControl)) ===
            "eligible-order"
            ? "newSession.autoDeviceHintEligible"
            : "newSession.autoDeviceHint",
        ),
      cloudDisabledReason: environmentCloudDisabledReason(modelControl),
      hostDisabledReason: modelControl.hostEnvironmentDisabledReason(),
    };
  });
  protected readonly busy = computed(() => this.adoption.saving() || this.view().busy);

  protected readonly showEmpty = computed(() => {
    const view = this.view();
    return (
      !this.profilesPending() &&
      !view.showLocal &&
      view.devices.length === 0 &&
      view.cloudProfiles.length === 0 &&
      view.hosted.length === 0 &&
      !view.showHostedSetup &&
      !view.showMissingCloud &&
      !view.showSuggestion
    );
  });
  /** While the profiles are on their way, their title stands above the skeleton. */
  protected readonly cloudHeading = computed((): "none" | "shown" | "pending" => {
    const view = this.view();
    if (view.cloudProfiles.length > 0) {
      return "shown";
    }
    if (this.profilesPending() && view.isAdmin && view.canWrite) {
      return "pending";
    }
    return view.showSuggestion || view.showMissingCloud ? "shown" : "none";
  });

  protected readonly localItem = computed((): SessionMenuItemData => {
    const view = this.view();
    return {
      value: "gateway",
      label: view.localName,
      icon: this.icons.home,
      summary: t("newSession.runsOnGateway"),
      compact: true,
      checked: this.state().kind === "local",
      disabled: Boolean(view.hostDisabledReason),
      title: view.hostDisabledReason,
      onSelect: () => this.params().place.selectDevice(""),
    };
  });
  protected readonly deviceItems = computed(() =>
    this.view().devices.map((device) => ({ device, item: this.deviceItem(device) })),
  );
  protected readonly hostedItems = computed(() =>
    this.view().hosted.map((entry): SessionMenuItemData => ({
      value: `runtime:${entry.id}`,
      label: entry.label,
      icon: this.icons.cloud,
      compact: true,
      summary: t("newSession.hostedHint"),
      selectedSummary: entry.model,
      checked: this.state().hostedRuntimeId === entry.id,
      disabled: Boolean(entry.disabledReason),
      title: entry.disabledReason,
      onSelect: () => this.params().place.selectHostedEnvironment(entry.id),
    })),
  );
  protected readonly offersHostedSetup = computed(
    () => !this.view().hosted.some((entry) => entry.id === "agentsapi"),
  );
  protected readonly suggestedItem = computed((): SessionMenuItemData => {
    const { cloudDisabledReason } = this.view();
    return {
      value: "suggested-cloud",
      label: t("newSession.cloud"),
      compact: true,
      checked: false,
      disabled: Boolean(cloudDisabledReason),
      title: cloudDisabledReason,
      onSelect: () => this.adoption.adopt(),
    };
  });
  protected readonly missingCloudItem = computed((): SessionMenuItemData => {
    const { cloudProfileId } = this.params().place;
    return {
      value: `cloud:${cloudProfileId}`,
      label: cloudProfileId,
      icon: this.icons.cloud,
      description: t("newSession.catalogUnavailable"),
      compact: true,
      checked: true,
      disabled: true,
      title: t("newSession.catalogUnavailable"),
      onSelect: () => undefined,
    };
  });
  protected readonly cloudItems = computed((): CloudProfileMenuItemsOptions => {
    const { place } = this.params();
    const { cloudDisabledReason, cloudProfiles } = this.view();
    const { selectedMachineId, selectedOsId } = this.state();
    return {
      profiles: cloudProfiles,
      selectedId: place.cloudProfileId,
      selectedOs: selectedOsId,
      selectedMachine: selectedMachineId,
      onSelectOs: (id) => this.selectCloudOption("os", id),
      onSelectMachine: (id) => this.selectCloudOption("machine", id),
      submitting: this.busy(),
      disabled: Boolean(cloudDisabledReason),
      disabledReason: cloudDisabledReason,
      profileDisabledReason: (profile) =>
        environmentCloudDisabledReason(place.modelControl, profile),
      onSelect: (id, useDefaults) => {
        if (useDefaults) {
          place.cloudMachines.applyPending(id);
        }
        place.selectCloudProfile(id);
      },
    };
  });

  protected search(query: string): void {
    this.navigation?.clear();
    this.params().place.browser.changeEnvironmentQuery(query);
  }

  protected manageCloudWorkers(): void {
    const { onNavigate, place } = this.params();
    place.browser.close();
    onNavigate("cloud-workers");
  }

  private deviceItem(device: DevicePlacementOption): SessionMenuItemData {
    const { context, place } = this.params();
    const { deviceId, workerSlots } = device;
    const canUpdate =
      device.updateSupported &&
      hasOperatorPairingAccess(context?.gateway.snapshot.hello?.auth ?? null);
    return {
      value: `device:${deviceId}`,
      label: device.label,
      sub: device.subtitle,
      platform: device.platform ? prettifyPlatform(device.platform) : undefined,
      capabilityLabels: environmentCapabilityLabels(device.capabilities),
      hideDetails: device.hideDetails,
      remediation: device.remediation,
      updateStatus: device.updateStatus,
      onUpdate: canUpdate ? () => this.requestDeviceUpdate(deviceId) : undefined,
      capacityLabel:
        device.selectable && workerSlots
          ? t("newSession.concurrentSessionsValue", {
              used: String(workerSlots.total - workerSlots.available),
              total: String(workerSlots.total),
            })
          : undefined,
      compact: true,
      checked: this.state().kind === "device" && place.deviceId === deviceId,
      disabled: !device.selectable,
      title: device.disabledReason,
      onSelect: () => this.params().place.selectDevice(deviceId),
    };
  }

  private async requestDeviceUpdate(nodeId: string): Promise<void> {
    const client = untracked(this.params).context?.gateway.snapshot.client;
    if (!client) {
      throw new UserFacingError(t("common.offline"));
    }
    await client.request("node.update", { nodeId });
    await untracked(this.params).gateway.inventory.refresh();
  }

  private selectCloudOption(kind: "os" | "machine", id: string): void {
    const { onChange, pendingPlacement, place, submitting } = this.params();
    place.cloudMachines[kind === "os" ? "selectOs" : "select"](
      place.cloudProfileId,
      id,
      this.state().cloudProfiles,
      submitting || pendingPlacement,
      onChange,
    );
  }
}
