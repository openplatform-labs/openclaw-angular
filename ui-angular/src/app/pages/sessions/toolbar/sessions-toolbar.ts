import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionArchivedFilter } from "@ui/lib/sessions/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { SearchField } from "../../../shared/ui/search-field";
import { ContextNewSessionAction } from "../../../shell/sidebar/frame/new-session-link";
import { SessionsPageStore } from "../state";
import { TranscriptSearchForm } from "../transcript-search/transcript-search-form";
import { SessionFilters } from "./session-filters";

/** Searches and narrows the list, starts to select, and starts a session. */
@Component({
  selector: "app-sessions-toolbar",
  imports: [
    Button,
    ContextNewSessionAction,
    IconButton,
    SearchField,
    SessionFilters,
    SettingsSegmentedButtons,
    SettingsStatus,
    TranscriptSearchForm,
    TranslatePipe,
  ],
  template: `
    <app-search-field
      size="sm"
      class="sessions-search"
      [label]="'sessionsView.searchPlaceholder' | t"
      [query]="store.searchQuery()"
      (queryChange)="store.setSearchQuery($event)"
    />
    <app-transcript-search-form />
    <app-settings-segmented-buttons
      class="sessions-state"
      [label]="'sessionsView.sessionState' | t"
      [options]="statuses()"
      [value]="store.statusFilter()"
      (valueChange)="store.setStatusFilter($event)"
    />
    <span class="sessions-controls__fill"></span>
    <app-session-filters />
    @if (phone()) {
      <button
        appIconButton
        class="sessions-select sessions-select--icon"
        [size]="36"
        [icon]="selectIcon"
        [label]="'sessionsView.select' | t"
        [tooltip]="false"
        (click)="store.startSelecting()"
      ></button>
    } @else {
      <button
        appButton
        type="button"
        kind="ghost"
        class="sessions-select"
        [icon]="selectIcon"
        [attr.aria-label]="'sessionsView.select' | t"
        (click)="store.startSelecting()"
      >
        <span class="sessions-controls__label">{{ "sessionsView.select" | t }}</span>
      </button>
    }
    <app-context-new-session-action
      linkClass="sessions-new-session"
      [agentId]="store.navigation().agentId"
      [label]="'newSession.title' | t"
      [showLabel]="!phone()"
      [showTooltip]="false"
    />
    @if (store.commandPending() && !store.preparingArchivedDelete()) {
      <span class="sessions-controls__status" role="status"
        ><app-settings-status kind="muted" [label]="'common.working' | t"
      /></span>
    }
  `,
  styleUrl: "./sessions-toolbar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sessions-controls",
    role: "toolbar",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsToolbar {
  protected readonly store = inject(SessionsPageStore);
  protected readonly phone = mediaQuery(NARROW);
  protected readonly selectIcon = iconFor("listChecks");
  protected readonly label = () => t("sessionsView.filterControls");
  protected readonly statuses = computed((): { value: SessionArchivedFilter; label: string }[] => [
    { value: "active", label: t("common.active") },
    { value: "archived", label: t("sessionsView.archived") },
    { value: "all", label: t("sessionsView.all") },
  ]);
}
