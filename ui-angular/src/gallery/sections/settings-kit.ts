import { ChangeDetectionStrategy, Component, computed, signal } from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import bell from "@carbon/icons/es/notification/20.js";
import play from "@carbon/icons/es/play/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import tag from "@carbon/icons/es/tag/16.js";
import type { NavigationRouteId } from "@ui/app-navigation.ts";
import { CdsButton } from "../../app/shared/carbon/elements/button";
import { IconDirective } from "../../app/shared/carbon/icon.directive";
import {
  CatalogChip,
  CatalogChips,
  CatalogSection,
} from "../../app/shared/settings-kit/catalog-discovery";
import { FloatingHeaderActions } from "../../app/shared/settings-kit/floating-header-actions";
import { HubPageHeader, type HubPageTabs } from "../../app/shared/settings-kit/hub-page-header";
import { type HubTab, HubTabs } from "../../app/shared/settings-kit/hub-tabs";
import { DocsLink, LearnMoreLink, RetryAction } from "../../app/shared/settings-kit/links";
import { OptionCard, type OptionCardOption } from "../../app/shared/settings-kit/option-card";
import type { SettingsRowStatus } from "../../app/shared/settings-kit/row-inputs";
import {
  SettingsDetailsRow,
  SettingsDisclosure,
} from "../../app/shared/settings-kit/settings-disclosure";
import { SettingsNavRow } from "../../app/shared/settings-kit/settings-nav-row";
import { SettingsPage, SettingsPageHeader } from "../../app/shared/settings-kit/settings-page";
import { SettingsRow } from "../../app/shared/settings-kit/settings-row";
import { SettingsSecretInput } from "../../app/shared/settings-kit/settings-secret-input";
import { SettingsGroup, SettingsSection } from "../../app/shared/settings-kit/settings-section";
import { SettingsSectionHelp } from "../../app/shared/settings-kit/settings-section-help";
import { SettingsSegmented } from "../../app/shared/settings-kit/settings-segmented";
import { SettingsSegmentedButtons } from "../../app/shared/settings-kit/settings-segmented-buttons";
import { SettingsSelect } from "../../app/shared/settings-kit/settings-select";
import {
  SettingsPickerRow,
  SettingsSelectRow,
} from "../../app/shared/settings-kit/settings-select-row";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
  type SettingsStatusKind,
  SettingsValue,
} from "../../app/shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../app/shared/settings-kit/settings-toggle-row";
import { IconButton } from "../../app/shared/ui/icon-button";
import { InlineAlert } from "../../app/shared/ui/inline-alert";
import { SearchField } from "../../app/shared/ui/search-field";
import { GalleryState } from "../gallery-state";

interface RowState {
  readonly label: string;
  readonly description?: string;
  readonly status?: SettingsRowStatus | null;
  readonly error?: string | null;
  readonly readOnly?: string | boolean;
  readonly modified?: string;
  readonly usingDefault?: boolean;
}

const FAILED = "Not saved. The Gateway did not answer.";

@Component({
  selector: "gallery-settings-kit",
  imports: [
    CatalogChip,
    CatalogChips,
    CatalogSection,
    CdsButton,
    DocsLink,
    FloatingHeaderActions,
    GalleryState,
    HubPageHeader,
    HubTabs,
    IconButton,
    IconDirective,
    InlineAlert,
    LearnMoreLink,
    OptionCard,
    RetryAction,
    SearchField,
    SettingsDetailsRow,
    SettingsDisclosure,
    SettingsEmpty,
    SettingsGroup,
    SettingsNavRow,
    SettingsPage,
    SettingsPageHeader,
    SettingsPickerRow,
    SettingsRow,
    SettingsSecretInput,
    SettingsSection,
    SettingsSectionHelp,
    SettingsSegmented,
    SettingsSegmentedButtons,
    SettingsSelect,
    SettingsSelectRow,
    SettingsSkeleton,
    SettingsStatus,
    SettingsToggleRow,
    SettingsValue,
  ],
  templateUrl: "./settings-kit.html",
  styles: `
    .line {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: center;
      margin-bottom: var(--space-4);
    }

    .stack {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .hint {
      margin: var(--space-2) 0;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .step {
      margin-top: var(--space-3);
    }

    app-settings-section {
      margin-bottom: var(--space-5);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SettingsKitSection {
  protected readonly add = add;
  protected readonly bell = bell;
  protected readonly play = play;
  protected readonly renew = renew;
  protected readonly tag = tag;

  protected readonly on = signal(true);
  protected readonly secret = signal("sk-example-4f2a");
  protected readonly target = signal("panel");
  protected readonly targets = [
    { value: "panel", label: "Side panel" },
    { value: "tab", label: "New tab" },
    { value: "window", label: "Window", disabled: true },
  ];
  protected readonly effort = signal("");
  protected readonly efforts = [
    { value: "", label: "Default (medium)" },
    { value: "low", label: "Low" },
    { value: "high", label: "High" },
    { value: "max", label: "Maximum", disabled: true },
  ];
  protected readonly model = signal("opus");
  protected readonly models = [
    { value: "opus", label: "Opus", group: "Anthropic" },
    { value: "haiku", label: "Haiku", group: "Anthropic" },
    { value: "gemini", label: "Gemini", group: "Google" },
  ];
  protected readonly states: readonly RowState[] = [
    { label: "Saving", description: "Refuses changes, keeps the focus.", status: "saving" },
    { label: "Saved", description: "Until the owner takes it away.", status: "saved" },
    { label: "Error", description: "Hidden while there is an error.", error: FAILED },
    { label: "Error without a description", error: FAILED },
    { label: "Modified", description: "Differs from the default.", modified: "Unsaved changes" },
    { label: "Default", description: "Nobody chose this value.", usingDefault: true },
    { label: "Read-only", readOnly: "Set by the person who manages this Gateway." },
  ];
  protected readonly step = signal(0);
  protected readonly now = computed(
    () =>
      [
        { status: null, error: null },
        { status: "saving", error: null },
        { status: "saved", error: null },
        { status: null, error: FAILED },
      ][this.step() % 4] as { status: SettingsRowStatus | null; error: string | null },
  );
  protected readonly range = signal("week");
  protected readonly ranges = [
    { value: "day", label: "Last day", compactLabel: "1d" },
    { value: "week", label: "Last week", compactLabel: "7d", count: 12 },
    { value: "all", label: "All time", compactLabel: "All" },
  ];
  protected readonly kinds: readonly SettingsStatusKind[] = [
    "ok",
    "warn",
    "danger",
    "accent",
    "running",
    "muted",
  ];

  protected readonly opened = signal<NavigationRouteId>("sessions");
  protected readonly hub: HubPageTabs<NavigationRouteId> = {
    id: "gallery-hub",
    label: "Sessions",
    items: [
      { value: "sessions", label: "Sessions" },
      { value: "projects", label: "Projects", count: 4 },
      { value: "worktrees", label: "Worktrees" },
    ],
  };
  protected readonly tab = signal("notes");
  protected readonly tabs: readonly HubTab[] = [
    { value: "notes", label: "Notes" },
    { value: "people", label: "People", count: 12 },
    { value: "locked", label: "Locked", disabled: true },
    { value: "files", label: "Files", badge: "Missing" },
  ];
  protected readonly last = signal("part-14");
  protected readonly many: readonly HubTab[] = Array.from({ length: 16 }, (_, index) => ({
    value: `part-${index + 1}`,
    label: `Part ${index + 1}`,
  }));

  protected readonly query = signal("");
  protected readonly chosen = signal("All");
  protected readonly categories = [
    "All",
    "Productivity",
    "Developer tools",
    "Communication",
    "Home",
    "Media",
  ];
  protected readonly answer = signal("");
  protected readonly answers: readonly OptionCardOption[] = [
    { value: "ask", label: "Ask every time", description: "Nothing happens before you agree." },
    {
      value: "read",
      label: "Read only",
      description: "Files can be opened, but not changed.",
      recommended: true,
    },
    { value: "write", label: "Read and write" },
    { value: "none", label: "No access", description: "The folder stays closed." },
  ];
}
