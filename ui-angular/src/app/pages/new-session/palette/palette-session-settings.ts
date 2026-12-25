import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerCommandPaletteEnglish } from "@ui/i18n/locales/en-command-palette.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PaletteSessionPreferences } from "@ui/pages/new-session/palette-session-preferences.ts";
import { resolvePaletteSessionSettings } from "@ui/pages/new-session/palette-session-settings.ts";
import { repositoryIssueText } from "@ui/pages/new-session/submit-gates.ts";
import type { AgentSelectOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { Button } from "../../../shared/ui/button";
import { Checkbox } from "../../../shared/ui/checkbox";
import { iconFor } from "../../../shared/ui/icons";
import { ShortcutText } from "../../../shared/ui/kbd";
import { SwitchIndicator } from "../../../shared/ui/switch-indicator";
import { NewSessionAgentSelect } from "../pickers/agent-select";
import { RequiredSessionPlacement } from "../pickers/required-placement";
import { requiredPlacement } from "../places/place-controls";
import { createReadState } from "../places/read-state";
import { createPresentationAction } from "../submission/submission-action";
import { PalettePlaces } from "./palette-places";
import type { PalettePlace, PaletteSessionView } from "./palette-session-view";

registerEnglishCatalog(registerNewSessionSetupEnglish);
registerEnglishCatalog(registerCommandPaletteEnglish);

/** What the arrow keys go through. The rows of an open list have keys of their own. */
const CONTROLS =
  '[data-settings-control], cds-checkbox, [aria-haspopup="listbox"], [data-required-placement] button';
const NESTED = '[role="menu"], [role="listbox"], [aria-haspopup="menu"], [aria-haspopup="listbox"]';

/**
 * Two buttons of the command palette: with whom and with which settings a session starts, and
 * where. Port of PaletteSessionSettingsView in ui/src/pages/new-session.
 *
 *     <app-palette-session-settings [session]="settings()" />
 */
@Component({
  selector: "app-palette-session-settings",
  imports: [
    Button,
    Checkbox,
    IconDirective,
    NewSessionAgentSelect,
    PalettePlaces,
    Popover,
    PopoverBody,
    PopoverTrigger,
    RequiredSessionPlacement,
    ShortcutText,
    SwitchIndicator,
    TranslatePipe,
  ],
  templateUrl: "./palette-session-settings.html",
  styleUrl: "./styles/palette-session-settings.css",
  // The panels are in the popovers.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteSessionSettings {
  readonly session = input.required<PaletteSessionView>();

  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly settingsPopover = viewChild.required<Popover>("settings");
  private readonly projectPopover = viewChild.required<Popover>("project");
  private readonly rememberBox = viewChild(Checkbox);

  protected readonly settingsOpen = signal(false);
  protected readonly projectOpen = signal(false);
  protected readonly query = signal("");
  protected readonly icons = {
    chevron: iconFor("chevronDown"),
    folder: iconFor("folder"),
    worktree: iconFor("gitBranch"),
  };
  protected readonly paletteKeys = KEYBOARD_SHORTCUT_COMBOS.commandPalette;

  protected readonly view = computed(() => {
    const { options } = this.session();
    const { place } = options.draft;
    const { placementLocked, locked, machineLabel, cloudSummary, projectState } =
      resolvePaletteSessionSettings(options, "");
    const project = placementLocked
      ? machineLabel
      : place.hostedEnvironment
        ? t("newSession.hostedWorkspace")
        : projectState.label;
    return {
      placementLocked,
      locked,
      project,
      description: [
        project,
        !placementLocked && machineLabel,
        cloudSummary,
        place.worktree && t("newSession.checkoutWorktree"),
      ]
        .filter(Boolean)
        .join(" · "),
      worktree: place.worktree,
      worktreeOffered: place.checkoutVisible && !place.remoteRepository,
      worktreeLocked: locked || place.remotePlacement,
      worktreeReason: place.remotePlacement
        ? t("newSession.checkoutRemoteLocked")
        : place.worktreeAvailable()
          ? null
          : (repositoryIssueText(place.repository) ?? t("newSession.gitCheckUnavailable")),
    };
  });
  protected readonly agent = computed((): AgentSelectOptions => {
    const { options } = this.session();
    const { place } = options.draft;
    return {
      agents: place.agents(),
      variant: "default",
      agentId: place.agentId,
      agentIdentity: options.context?.agentIdentity,
      disabled: this.view().locked,
      onSelect: (id) => {
        place.selectAgentId(id);
        options.onChange();
      },
      identityTargetsRef: options.identityTargetsRef,
      onIdentityTargetsChange: options.onIdentityTargetsChange,
    };
  });

  private readonly profilesRead = createReadState(
    () => this.session().options.draft.gateway.cloudProfilesRead,
  );
  protected readonly required = computed(() =>
    this.view().placementLocked
      ? requiredPlacement(
          this.session().options.draft.gateway,
          this.profilesRead().kind === "pending",
        )
      : null,
  );

  private readonly preferences = computed(() => this.session().options.preferences);
  protected readonly remembered = computed(() => {
    const { available, failed, remember } = this.session().options.preferences;
    return { available, failed, checked: remember };
  });
  private readonly action = createPresentationAction(
    () => this.session().options.preferences,
    (preferences) => preferences.presentationLifetime,
    (preferences) => preferences.reportFailure(),
  );
  protected readonly saving = this.action.saving;
  /** The box shows what the draft remembers, also after a change that was refused. */
  protected readonly changeRemember = (remember: boolean): boolean => {
    void this.action.submit(() => untracked(this.preferences).setRemember(remember));
    return false;
  };

  constructor() {
    const registerClose = computed(() => this.session().registerClose);
    effect((onCleanup) => {
      const register = registerClose();
      const preferences = this.preferences();
      const unregister = untracked(() => register(() => this.close(preferences)));
      onCleanup(() => {
        preferences.retirePresentation();
        unregister();
      });
    });
  }

  protected settingsChanged(open: boolean): void {
    this.settingsOpen.set(open);
    if (open) {
      this.projectPopover().close("none");
    } else {
      this.session().options.preferences.retirePresentation();
    }
  }

  protected projectChanged(open: boolean): void {
    this.projectOpen.set(open);
    if (open) {
      this.settingsPopover().close("none");
    } else {
      this.query.set("");
    }
  }

  protected choosePlace({ machine, projectId }: PalettePlace): void {
    const { options } = this.session();
    if (this.view().locked || machine.disabledReason) {
      return;
    }
    machine.select();
    if (!machine.singleChoice) {
      const { place } = options.draft;
      if (projectId) {
        place.selectProjectId(projectId);
      } else if (machine.remote) {
        place.selectNewWorkspace();
      } else {
        place.applyFolder(place.workspacePath());
      }
    }
    options.onChange();
    this.dismiss(this.projectPopover());
  }

  protected toggleWorktree(): void {
    const { draft, onChange } = this.session().options;
    draft.place.selectWorktree(!draft.place.worktree);
    onChange();
  }

  protected async retry(): Promise<void> {
    await this.action.submit(() => this.session().options.preferences.retry())?.catch(() => {});
    afterNextRender(
      () => {
        const box = this.rememberBox();
        // The button that had the focus is gone.
        if (
          untracked(this.settingsOpen) &&
          !untracked(this.remembered).failed &&
          this.document.activeElement === this.document.body
        ) {
          box?.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || isComposingKeyboardEvent(event)) {
      return;
    }
    if (event.composedPath().some((node) => node instanceof Element && node.matches(NESTED))) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.dismiss(this.projectPopover().isOpen() ? this.projectPopover() : this.settingsPopover());
      return;
    }
    const panel = event.currentTarget;
    if (!["ArrowDown", "ArrowUp"].includes(event.key) || !(panel instanceof HTMLElement)) {
      return;
    }
    const controls = [...panel.querySelectorAll<HTMLElement>(CONTROLS)].filter(
      (control) => !control.matches(":disabled, [disabled]"),
    );
    if (controls.length === 0) {
      return;
    }
    const current = controls.findIndex((control) => control === panel.ownerDocument.activeElement);
    event.preventDefault();
    event.stopPropagation();
    const step = event.key === "ArrowDown" ? 1 : -1;
    controls[(current + step + controls.length) % controls.length]?.focus();
  }

  private dismiss(popover: Popover): void {
    popover.close();
    popover.trigger()?.focus({ preventScroll: true });
  }

  private close(preferences: PaletteSessionPreferences): void {
    preferences.retirePresentation();
    this.settingsOpen.set(false);
    this.projectOpen.set(false);
    this.query.set("");
  }
}
