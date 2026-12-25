import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { fileGroups } from "../state/workshop-library";
import { WorkshopReadState } from "./read-state";
import { WorkshopText } from "./version-content";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The scripts, templates and references of a skill, beside the one that is open. */
@Component({
  selector: "app-workshop-files",
  imports: [SettingsEmpty, TranslatePipe, WorkshopReadState, WorkshopText],
  template: `
    @if (files().length === 0) {
      <app-settings-empty [message]="'skillWorkshop.viewer.noFiles' | t" />
    } @else {
      <div class="sw-files">
        <div class="sw-files__list">
          @for (group of groups(); track group.folder) {
            @if (group.folder) {
              <span class="sw-files__folder">{{ group.folder }}</span>
            }
            <ul [attr.aria-label]="group.folder || null">
              @for (file of group.files; track file.path) {
                <li>
                  <button
                    type="button"
                    class="sw-files__item"
                    [attr.aria-current]="file.path === active() ? 'true' : null"
                    [attr.title]="file.path"
                    (click)="open(file.path)"
                  >
                    {{ file.name }}
                  </button>
                </li>
              }
            </ul>
          }
        </div>
        <div class="sw-files__content">
          @if (active(); as path) {
            <app-workshop-read-state>
              @if (store.viewer()?.result; as result) {
                <app-workshop-text [source]="result.content" [path]="path" />
              }
            </app-workshop-read-state>
          } @else {
            <app-settings-empty [message]="'skillWorkshop.viewer.pickFile' | t" />
          }
        </div>
      </div>
    }
  `,
  styleUrl: "../styles/skill-files.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopFiles {
  readonly files = input.required<readonly string[]>();

  protected readonly store = inject(SkillWorkshopStore);
  protected readonly groups = computed(() => fileGroups(this.files()));
  protected readonly active = computed(() => {
    const path = this.store.viewer()?.target.filePath;
    return path !== undefined && this.files().includes(path) ? path : null;
  });

  protected open(filePath: string): void {
    const target = this.store.viewer()?.target;
    if (target) {
      void this.store.open({ ...target, filePath });
    }
  }
}
