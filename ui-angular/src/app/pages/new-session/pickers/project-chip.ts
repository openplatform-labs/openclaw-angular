import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ProjectBrowserFocus } from "@ui/pages/new-session/draft-place-browser.ts";
import { remoteFolderPath, type resolveProjectChip } from "@ui/pages/new-session/project-chip.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { iconFor } from "../../../shared/ui/icons";
import { projectFolderIcon } from "./picker-icons";
import { ProjectIcon } from "./project-icon";
import { SessionPicker } from "./session-picker";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type ProjectState = ReturnType<typeof resolveProjectChip>;

const content = lazyComponent(() =>
  retryControlUiImport(() => import("./project-picker-content")).then(
    (module) => module.ProjectPickerContent,
  ),
);

/** What the session works on: a project, a repository or a folder. */
@Component({
  selector: "app-project-chip",
  imports: [IconDirective, ProjectIcon, SessionPicker],
  template: `
    <app-session-picker
      kind="project"
      [label]="label()"
      [value]="labelPending() ? undefined : name()"
      [summary]="summary()"
      [triggerTitle]="path() || undefined"
      [triggerAttributes]="triggerAttributes()"
      [params]="params()"
      [content]="content"
      [contentInputs]="{
        params: params(),
        state: state(),
        nativeTerminal: nativeTerminal(),
        focus: focus(),
      }"
    >
      <ng-container ngProjectAs="[pickerIcon]">
        @if (params().place.browser.projectId; as projectId) {
          <app-project-icon [context]="params().context" [projectId]="projectId" />
        } @else {
          <svg [appIcon]="params().place.browser.remoteProject ? github : folder"></svg>
        }
      </ng-container>
    </app-session-picker>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectChip {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly state = input.required<ProjectState>();
  /** For a program in a terminal, which only has a folder. */
  readonly nativeTerminal = input(false);
  readonly labelPending = input(false);
  readonly focus = input<ProjectBrowserFocus>();

  private readonly picker = viewChild.required(SessionPicker);
  protected readonly content = content;
  protected readonly folder = projectFolderIcon;
  protected readonly github = iconFor("github");
  protected readonly path = computed(() =>
    remoteFolderPath(this.params().place, this.nativeTerminal()),
  );
  protected readonly name = computed(() => {
    const path = this.path();
    return path === undefined
      ? this.state().label
      : pathDisplayName(path.trim()) || t("newSession.deviceFolder");
  });
  protected readonly label = computed(() =>
    this.labelPending() ? t("newSession.what") : `${t("newSession.what")}: ${this.name()}`,
  );
  private readonly warning = computed(() => {
    const { place } = this.params();
    return place.deviceFolder ? place.deviceFolderRuntimeUnsupportedReason : undefined;
  });
  protected readonly summary = computed(() =>
    this.warning() ? t("newSession.deviceFolderModelUnsupported") : undefined,
  );
  protected readonly triggerAttributes = computed(() => ({
    "data-project-id": this.params().place.browser.projectId || undefined,
    "aria-description": (this.warning() ?? this.path()) || undefined,
  }));

  elements(): readonly HTMLElement[] {
    return this.picker().elements();
  }
}
