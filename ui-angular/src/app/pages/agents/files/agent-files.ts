import { ChangeDetectionStrategy, Component, computed, ElementRef, viewChild } from "@angular/core";
import view from "@carbon/icons/es/view/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { HubTabs, type HubTab } from "../../../shared/settings-kit/hub-tabs";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "../../../shared/settings-kit/settings-select";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { AgentPanel } from "../shell/agent-panel";
import { createAgentFilesPanel } from "../state/files-panel";
import { AgentFilePreview } from "./agent-file-preview";
import { AgentTemplateScripts } from "./template-scripts";

registerEnglishCatalog(registerSettingsEnglish);

/** The core files of the agent's workspace, with an editor for the one that is open. */
@Component({
  selector: "app-agent-files",
  imports: [
    AgentFilePreview,
    AgentTemplateScripts,
    Button,
    HubTabs,
    InlineAlert,
    RefreshButton,
    SettingsEmpty,
    SettingsSection,
    SettingsSelect,
    SettingsSkeleton,
    TranslatePipe,
  ],
  templateUrl: "./agent-files.html",
  styleUrl: "./agent-files.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentFiles extends AgentPanel {
  protected readonly canWrite = computed(() => this.page().access.canWriteFiles);
  protected readonly files = createAgentFilesPanel(() => {
    const page = this.page();
    return {
      ...page.agentFiles,
      presentationRetired: page.presentationRetired,
      data: this.data(),
      agentId: this.agent().id,
      canWrite: this.canWrite(),
    };
  });
  protected readonly viewIcon = view;

  protected readonly tabs = computed((): HubTab[] => {
    const disabled = this.files.loading();
    return (this.files.tabs() ?? []).map(({ name, label, missing }) => ({
      value: name,
      label,
      badge: missing ? t("agents.files.missing") : null,
      disabled,
    }));
  });
  /** The first entry says what the list does, and stays selected. */
  protected readonly creatable = computed((): SettingsSelectOption[] => [
    { value: "", label: t("agents.files.addFile") },
    ...this.files.creatable().map(({ name, label }) => ({ value: name, label })),
  ]);
  /** Another file is another preview, also while the dialog is on its way out. */
  protected readonly previewScope = computed(() =>
    JSON.stringify([this.agent().id, this.files.entry()?.name, this.files.hasContent()]),
  );

  protected readonly editor = viewChild<ElementRef<HTMLTextAreaElement>>("editor");
  private readonly saveButton = viewChild("saveButton", {
    read: ElementRef<HTMLButtonElement>,
  });

  protected readonly addFile = (name: string): boolean => {
    if (name) {
      this.files.select(name);
    }
    return false;
  };

  protected reload(event: Event): void {
    void this.files.reload(this.focusOnResolution(event, () => this.editor()?.nativeElement));
  }

  protected overwrite(event: Event): void {
    void this.files.overwrite(
      this.focusOnResolution(event, () => this.saveButton()?.nativeElement),
    );
  }

  /** The button that solved the conflict goes away with it. */
  private focusOnResolution({ currentTarget }: Event, target: () => HTMLElement | undefined) {
    const presentation = this.page().presentationRetired();
    return () => {
      if (
        presentation === this.page().presentationRetired() &&
        currentTarget === document.activeElement
      ) {
        target()?.focus();
      }
    };
  }
}
