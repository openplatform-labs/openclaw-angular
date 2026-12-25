import { ChangeDetectionStrategy, Component, computed, input, output, signal } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { RetryAction } from "../../../shared/settings-kit/links";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "../../../shared/settings-kit/settings-select";
import { Checkbox } from "../../../shared/ui/checkbox";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import {
  type AgentSelection,
  type AgentSelectionMode,
  createAgentSelection,
  type NotificationAgentCatalog,
  selectedIds,
} from "./notification-agents";

registerEnglishCatalog(registerSettingsEnglish);

/** Chooses the agents that notify: all, some, or for a device the same as the account. */
@Component({
  selector: "app-notification-agent-dialog",
  imports: [
    CdsButton,
    Checkbox,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    RetryAction,
    SearchField,
    SettingsSelect,
    TranslatePipe,
  ],
  templateUrl: "./agent-selection-dialog.html",
  styleUrl: "./agent-selection-dialog.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentSelectionDialog {
  readonly initial = input.required<AgentSelection>();
  readonly catalog = input.required<NotificationAgentCatalog | undefined>();
  readonly savedIds = input.required<readonly string[] | undefined>();
  readonly inherit = input(false);
  readonly disabled = input(false);
  /** Something of the notifications is being saved. */
  readonly writePending = input(false);
  /** The choice of the agents itself is being saved. */
  readonly saving = input(false);

  /** Undefined follows the account, an empty list stands for all agents. */
  readonly saveSelection = output<string[] | undefined>();
  readonly loadAgents = output<void>();
  readonly closed = output<void>();

  protected readonly query = signal("");
  protected readonly draft = createAgentSelection({
    initial: this.initial,
    catalog: this.catalog,
    savedIds: this.savedIds,
    query: this.query,
  });
  protected readonly blocked = computed(
    () => this.disabled() || this.writePending() || this.draft.incomplete(),
  );
  protected readonly modes = computed((): SettingsSelectOption<AgentSelectionMode>[] => [
    ...(this.inherit()
      ? [{ value: "inherit" as const, label: t("configView.notifications.inherit") }]
      : []),
    { value: "all", label: t("configView.notifications.allAgents") },
    { value: "specific", label: t("configView.notifications.specificAgents") },
  ]);

  /** As in a form. An Enter that ends an IME composition is not meant for it. */
  protected saveOnEnter(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      this.save();
    }
  }

  protected save(): void {
    if (!this.blocked()) {
      this.saveSelection.emit(selectedIds(this.draft.selection()));
    }
  }
}
