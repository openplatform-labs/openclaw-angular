import { ChangeDetectionStrategy, Component, computed, inject, signal } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { undoMutationFor, type WorkshopMutation } from "@ui/pages/skill-workshop/api.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { iconFor } from "../../../shared/ui/icons";
import { RelativeTime } from "../../../shared/ui/relative-time";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { changeLabel } from "../state/workshop-library";
import { WorkshopReadState } from "./read-state";
import { WorkshopVersionContent } from "./version-content";
import { WorkshopAction } from "./workshop-action";

registerEnglishCatalog(registerSkillWorkshopEnglish);

type TimelineEntry = {
  readonly id: string;
  readonly who: string;
  readonly why?: string;
  readonly when: number;
  /** The saved version from before the change, while the gateway still has it. */
  readonly versionId?: string;
  readonly action?: { label: string; hint?: string; key: string; mutation: WorkshopMutation };
};

let instances = 0;

/** Every change of the open skill, with the versions that can be read and brought back. */
@Component({
  selector: "app-workshop-timeline",
  imports: [
    IconDirective,
    RelativeTime,
    SettingsEmpty,
    TranslatePipe,
    WorkshopAction,
    WorkshopReadState,
    WorkshopVersionContent,
  ],
  template: `
    @if (entries().length === 0) {
      <app-settings-empty [message]="'skillWorkshop.changes.empty' | t" />
    } @else {
      <ol class="sw-timeline">
        @for (entry of entries(); track entry.id) {
          @let open = entry.id === openEntry();
          @let bodyId = id + "-" + $index;
          <li class="sw-timeline__item" [class.sw-timeline__item--open]="open">
            <div class="sw-timeline__row">
              <div class="sw-timeline__text">
                <span class="sw-timeline__who">{{ entry.who }}</span>
                @if (entry.why) {
                  <span class="sw-timeline__why">{{ entry.why }}</span>
                }
                <app-relative-time class="sw-timeline__when" [timestampMs]="entry.when" />
              </div>
              <div class="sw-timeline__actions">
                @if (entry.action; as action) {
                  <app-workshop-action
                    [label]="action.label"
                    [hint]="action.hint"
                    [mutation]="action.mutation"
                    [actionKey]="action.key"
                  />
                }
                @if (entry.versionId; as versionId) {
                  <button
                    type="button"
                    class="sw-history__toggle"
                    [attr.title]="live() ? ('skillWorkshop.changes.compareTitle' | t) : null"
                    [attr.aria-expanded]="open"
                    [attr.aria-controls]="open ? bodyId : null"
                    (click)="toggle(entry.id, versionId, !open)"
                  >
                    {{
                      (live() ? "skillWorkshop.changes.compare" : "skillWorkshop.changes.view") | t
                    }}
                    <svg [appIcon]="chevron"></svg>
                  </button>
                }
              </div>
            </div>
            @if (open) {
              <div class="sw-timeline__body" [id]="bodyId">
                <app-workshop-read-state>
                  @let viewer = store.viewer();
                  @if (viewer?.result; as result) {
                    <app-workshop-version-content
                      [content]="result.content"
                      [current]="viewer?.current"
                    />
                  }
                </app-workshop-read-state>
              </div>
            }
          </li>
        }
      </ol>
    }
  `,
  styleUrl: "../styles/skill-timeline.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopTimeline {
  protected readonly store = inject(SkillWorkshopStore);
  protected readonly id = `sw-history-${(instances += 1)}`;
  protected readonly chevron = iconFor("chevronDown");
  private readonly toggled = signal<{ name: string; entry: string } | null>(null);

  private readonly name = computed(() => this.store.viewer()?.target.name ?? "");
  protected readonly live = computed(
    () => this.store.snapshot()?.list.skills.some((skill) => skill.name === this.name()) ?? false,
  );
  protected readonly entries = computed((): TimelineEntry[] => {
    const snapshot = this.store.snapshot();
    if (!snapshot) {
      return [];
    }
    const { list } = snapshot;
    const name = this.name();
    const changes = snapshot.changes.filter((change) => change.skillName === name);
    const versions = list.archived.find((skill) => skill.name === name)?.versions ?? [];
    const listed = new Set(changes.map((change) => change.versionId));
    return [
      ...changes.map((change, index) => {
        const undo = undoMutationFor(change, list);
        const { versionId } = change;
        return {
          id: change.id,
          who: changeLabel(change),
          why: change.summary,
          when: change.createdAtMs,
          versionId: versions.some((version) => version.id === versionId) ? versionId : undefined,
          action:
            undo && (index === 0 || undo.method === "skills.workshop.restore")
              ? {
                  label: t(
                    index === 0
                      ? "skillWorkshop.changes.undo"
                      : "skillWorkshop.changes.restoreBefore",
                  ),
                  hint: t("skillWorkshop.changes.undoTitle", { name }),
                  key: `undo:${change.id}`,
                  mutation: undo,
                }
              : undefined,
        };
      }),
      // Versions that are older than the feed of changes.
      ...versions
        .filter((version) => !listed.has(version.id))
        .map((version) => ({
          id: version.id,
          who: t("skillWorkshop.changes.savedBefore", {
            action: t(`skillWorkshop.changes.actions.${version.action}`),
          }),
          when: version.createdAtMs,
          versionId: version.id,
          action: {
            label: t("skillWorkshop.viewer.restore"),
            key: `restore:${name}:${version.id}`,
            mutation: {
              method: "skills.workshop.restore" as const,
              name,
              versionId: version.id,
            },
          },
        })),
    ];
  });
  /** Closed again when something else was opened. */
  protected readonly openEntry = computed(() => {
    const toggled = this.toggled();
    const target = this.store.viewer()?.target;
    const entry = this.entries().find(({ id }) => id === toggled?.entry);
    return toggled?.name === target?.name &&
      entry?.versionId !== undefined &&
      entry.versionId === target?.versionId
      ? entry.id
      : null;
  });

  protected toggle(entry: string, versionId: string, open: boolean): void {
    const name = this.name();
    this.toggled.set(open ? { name, entry } : null);
    if (open) {
      void this.store.open({ name, filePath: "SKILL.md", versionId });
    }
  }
}
