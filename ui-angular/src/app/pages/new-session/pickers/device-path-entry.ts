import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  viewChild,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ProjectBrowserFocus } from "@ui/pages/new-session/draft-place-browser.ts";
import { isAbsolutePath } from "@ui/pages/new-session/path.ts";
import { remoteFolderPath } from "@ui/pages/new-session/project-chip.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { ProjectFocus } from "./project-focus.directive";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Asks for a folder on a computer whose folders cannot be listed. */
@Component({
  selector: "app-device-path-entry",
  imports: [Button, ProjectFocus, TranslatePipe],
  template: `
    <form data-chat-autotype-exempt (submit)="submit($event)">
      <label class="new-session-page__device-path-entry">
        <span>{{ "newSession.deviceFolderPath" | t }}</span>
        <input
          #field
          type="text"
          appProjectFocus="path"
          [appProjectFocusIn]="focus()"
          [attr.autofocus]="terminalFolder() ? '' : null"
          [value]="path()"
          [placeholder]="'newSession.deviceFolderPathPlaceholder' | t"
          (input)="path.set(field.value)"
        />
      </label>
      <div class="new-session-page__browser-actions">
        @if (!terminalFolder()) {
          <button
            appButton
            type="button"
            kind="tertiary"
            (click)="params().place.browser.showRoot()"
          >
            {{ "common.back" | t }}
          </button>
        }
        <button appButton type="submit" [disabled]="!canUse()">
          {{ "newSession.browserUse" | t }}
        </button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicePathEntry {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly nativeTerminal = input(false);
  readonly focus = input<ProjectBrowserFocus>();

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");
  protected readonly terminalFolder = computed(
    () => this.nativeTerminal() && this.params().place.terminalOnNode,
  );
  private readonly selectedPath = computed(
    () => remoteFolderPath(this.params().place, this.nativeTerminal()) ?? "",
  );
  /** Typed text stays until another folder is selected. A refresh of the inventory is none. */
  protected readonly path = linkedSignal(() => this.selectedPath());
  protected readonly canUse = computed(() => {
    const { pendingPlacement, place, submitting } = this.params();
    return (
      isAbsolutePath(this.path().trim()) &&
      (this.terminalFolder() || place.deviceFolderAvailable) &&
      !submitting &&
      !pendingPlacement
    );
  });

  constructor() {
    afterNextRender(() => {
      if (this.terminalFolder() && this.params().place.browser.popoverOpen("project")) {
        this.field().nativeElement.focus({ preventScroll: true });
      }
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.canUse()) {
      return;
    }
    const { place } = this.params();
    const path = this.path().trim();
    if (this.terminalFolder()) {
      place.applyFolder(path);
      place.browser.close();
    } else {
      place.selectDeviceFolder(path);
    }
  }
}
