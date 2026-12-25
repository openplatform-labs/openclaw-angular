import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
} from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopReadState } from "./read-state";
import { WorkshopVersionContent } from "./version-content";
import { WorkshopAction } from "./workshop-action";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The instructions of the open skill, or what changed since the version that is open. */
@Component({
  selector: "app-workshop-instructions",
  imports: [Button, TranslatePipe, WorkshopAction, WorkshopReadState, WorkshopVersionContent],
  template: `
    <app-workshop-read-state>
      @if (version(); as version) {
        <div class="sw-version-bar">
          <span>
            <strong>{{ "skillWorkshop.viewer.viewingVersion" | t: { time: version.time } }}</strong>
            @if (version.compared) {
              · {{ "skillWorkshop.viewer.diffHint" | t }}
            }
          </span>
          <span class="sw-version-bar__actions">
            @if (version.compared) {
              <button appButton type="button" kind="ghost" (click)="showCurrent(version.name)">
                {{ "skillWorkshop.viewer.backToCurrent" | t }}
              </button>
            }
            <app-workshop-action
              [label]="
                (version.compared
                  ? 'skillWorkshop.viewer.restoreVersion'
                  : 'skillWorkshop.viewer.restore'
                ) | t
              "
              [mutation]="version.restore"
              [actionKey]="'restore:' + version.name + ':' + version.id"
            />
          </span>
        </div>
      }
      @if (store.viewer(); as viewer) {
        @if (viewer.result; as result) {
          <app-workshop-version-content [content]="result.content" [current]="viewer.current" />
        }
      }
    </app-workshop-read-state>
  `,
  styles: `
    /* From ui/src/styles/skill-workshop.css. */
    .sw-version-bar {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
      padding: 7px 8px 7px 14px;
      border-radius: calc(12px * var(--openclaw-corner-radius-scale));
      background: var(--sw-tone);
      color: var(--muted-strong);
      font-size: 13px;

      strong {
        color: var(--text-strong);
        font-weight: 550;
      }
    }

    .sw-version-bar__actions {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      margin-inline-start: auto;
    }

    @media (forced-colors: active) {
      .sw-version-bar {
        outline: 1px solid CanvasText;
        outline-offset: -1px;
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopInstructions {
  protected readonly store = inject(SkillWorkshopStore);
  private readonly navigation = inject(WorkshopNavigation);
  private readonly injector = inject(Injector);

  /** Null for the live skill, and for the last version of an archived one, which stands for it. */
  protected readonly version = computed(() => {
    const viewer = this.store.viewer();
    if (!viewer?.target.versionId) {
      return null;
    }
    const { name, versionId: id } = viewer.target;
    const versions =
      this.store.snapshot()?.list.archived.find((skill) => skill.name === name)?.versions ?? [];
    const compared = viewer.current !== undefined;
    if (!compared && versions[0]?.id === id) {
      return null;
    }
    const createdAt = versions.find((version) => version.id === id)?.createdAtMs;
    return {
      id,
      name,
      compared,
      time: createdAt === undefined ? id : formatRelativeTimestamp(createdAt),
      restore: { method: "skills.workshop.restore" as const, name, versionId: id },
    };
  });

  protected showCurrent(name: string): void {
    void this.store.open({ name, filePath: "SKILL.md" });
    // The bar with the button is gone.
    afterNextRender(() => this.navigation.focusPanel(), { injector: this.injector });
  }
}
