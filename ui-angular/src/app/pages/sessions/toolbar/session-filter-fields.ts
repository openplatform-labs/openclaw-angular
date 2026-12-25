import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from "@angular/core";
import type { SessionsGroupBy } from "@ui/lib/sessions/table-grouping.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { agentScopeChoice, selectAgentScope } from "../../../shared/identity/agent-options";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { Checkbox } from "../../../shared/ui/checkbox";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { SessionsPageStore } from "../state";
import { DEFAULT_SESSION_FILTERS } from "../state/sessions-list-projection";

/** What the list shows and in which order, for the popover and the sheet of a phone. */
@Component({
  selector: "app-session-filter-fields",
  imports: [
    CdsButton,
    CdsTextInput,
    Checkbox,
    IconButton,
    IconDirective,
    SettingsDisclosure,
    SettingsSelect,
    Spinner,
    TranslatePipe,
  ],
  templateUrl: "./session-filter-fields.html",
  styleUrl: "./session-filter-fields.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionFilterFields {
  /** Offers the agent here, because the header of a phone has no room for it. */
  readonly withAgent = input(false, { transform: booleanAttribute });

  protected readonly store = inject(SessionsPageStore);
  protected readonly icons = {
    ascending: iconFor("arrowUp"),
    descending: iconFor("arrowDown"),
    plus: iconFor("plus"),
    refresh: iconFor("refresh"),
    trash: iconFor("trash"),
  };
  /** Open at first when something in it narrows the list. */
  protected readonly moreOpen = signal(
    this.store.filters().activeMinutes.trim() !== "" ||
      this.store.filters().limit.trim() !== DEFAULT_SESSION_FILTERS.limit,
  );
  protected readonly agentChoice = computed(() =>
    this.withAgent()
      ? agentScopeChoice({
          agents: this.store.agents(),
          selection: this.store.agentSelection,
          selectedId: this.store.agentScopeId(),
        })
      : null,
  );

  protected chooseAgent(allowAll: boolean, value: string): void {
    selectAgentScope({ selection: this.store.agentSelection }, allowAll, value);
  }

  protected groupBy(mode: SessionsGroupBy): void {
    this.store.setGroupBy(mode);
  }

  protected sortBy(column: string): void {
    this.store.setSort(column === "key" ? "key" : "updated", this.store.sortDir());
  }

  protected reverse(): void {
    this.store.setSort(this.store.sortColumn(), this.store.sortDir() === "asc" ? "desc" : "asc");
  }

  protected deleteArchived(): void {
    if (!this.store.preparingArchivedDelete()) {
      void this.store.deleteAllArchived();
    }
  }
}
