import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { createPlaceBrowser } from "../../../../pages/new-session/places/place-browser";
import { CdsButton } from "../../../carbon/elements/button";
import { IconDirective } from "../../../carbon/icon.directive";
import { DialogHeader } from "../../../dialogs/dialog-header";
import { ModalActions } from "../../../dialogs/modal-actions";
import { Menu, type MenuItem, type MenuItemContext } from "../../../floating/menu";
import { MenuTrigger } from "../../../floating/menu-trigger.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../floating/popover";
import {
  type GroupEnvironment,
  SessionGroupDefaults,
} from "../../substitutes/session-group-defaults-dialog";
import { PlaceBrowserPanel } from "../place-browser-panel";
import { injectDialogState } from "./dialog-state";

registerEnglishCatalog(registerSessionOrganizationEnglish);
registerEnglishCatalog(registerNewSessionSetupEnglish);

/** The folder and the environment that new sessions of a group start with. */
@Component({
  selector: "openclaw-session-group-defaults-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    IconDirective,
    Menu,
    MenuTrigger,
    ModalActions,
    PlaceBrowserPanel,
    Popover,
    PopoverBody,
    PopoverTrigger,
    TranslatePipe,
  ],
  templateUrl: "./session-group-defaults-dialog.html",
  styleUrl: "./session-group-defaults-dialog.css",
  // The popover and the menu draw their panels themselves.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGroupDefaultsDialog {
  protected readonly state = injectDialogState(SessionGroupDefaults);
  protected readonly icons = iconData;

  /** What code and tests look for: a folder without a choice counts as "local". */
  protected readonly environmentState = computed(() => {
    const repository = this.state.repository();
    return repository === "not_git" || repository === "unavailable" ? "local" : repository;
  });
  protected readonly environments = computed((): readonly MenuItem[] => {
    const selected = this.state.environment().value;
    return this.state.environments().map((environment) => ({
      id: environment.value,
      label: `${environment.label}, ${environment.description}`,
      type: "radio",
      checked: environment.value === selected,
      initialFocus: environment.value === selected,
      disabled: this.state.saving(),
      icon: iconData[environment.icon],
      content: this.environmentContent(),
      class: "session-group-defaults__mode-option",
      attributes: { "data-environment-mode": environment.value },
    }));
  });
  protected readonly browser = createPlaceBrowser(() => ({
    browser: this.state.browser(),
    id: "session-group-defaults-browser",
    label: "",
    registerProjectPath: null,
    registeringProject: false,
    onBack: () => this.state.leaveBrowser(),
    onRegisterProject() {},
    onClose: () => this.folders().close(),
    onApplyFolder: (path) => this.state.applyFolder(path),
  }));

  private readonly environmentContent =
    viewChild.required<TemplateRef<MenuItemContext>>("environmentContent");
  private readonly folders = viewChild.required<Popover>("folders");
  private readonly firstChoice = viewChild<ElementRef<HTMLElement>>("firstChoice");
  private readonly folderBrowser = viewChild(PlaceBrowserPanel);

  constructor() {
    // Each page of the popover starts at its first control.
    afterRenderEffect(() => {
      const page = this.folderBrowser() ?? this.firstChoice()?.nativeElement;
      if (untracked(() => this.folders().isOpen())) {
        page?.focus({ preventScroll: true });
      }
    });
  }

  protected useAgentWorkspace(): void {
    this.state.applyFolder("");
    this.folders().close();
  }

  protected environmentOf(id: string): GroupEnvironment | undefined {
    return this.state.environments().find((environment) => environment.value === id);
  }

  protected chooseEnvironment(id: string): void {
    const environment = this.environmentOf(id);
    if (environment) {
      this.state.chooseEnvironment(environment.value);
    }
  }
}
