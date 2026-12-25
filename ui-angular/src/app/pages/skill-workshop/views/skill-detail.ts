import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { PluginDetailShell } from "../../plugins/detail/detail-shell";
import { instructionsDescription } from "../state/instructions";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { UNUSED_ARCHIVE_DAYS, unusedDays, type WorkshopTab } from "../state/workshop-library";
import { WorkshopNavigation } from "../state/workshop-navigation";
import { WorkshopLoadErrors } from "./load-errors";
import { WorkshopSkillFacts } from "./skill-facts";
import { WorkshopFiles } from "./skill-files";
import { WorkshopInstructions } from "./skill-instructions";
import { WorkshopTimeline } from "./skill-timeline";
import { WorkshopAction } from "./workshop-action";
import { WorkshopTile } from "./workshop-tile";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** The page of a learned skill: its instructions, files and history beside its facts. */
@Component({
  selector: "app-workshop-skill-detail",
  imports: [
    InlineAlert,
    PluginDetailShell,
    SettingsSegmentedButtons,
    TranslatePipe,
    WorkshopAction,
    WorkshopFiles,
    WorkshopInstructions,
    WorkshopLoadErrors,
    WorkshopSkillFacts,
    WorkshopTile,
    WorkshopTimeline,
  ],
  template: `
    <app-plugin-detail-shell
      headingId="sw-detail"
      [name]="name()"
      [summary]="description()"
      [backHref]="listHref"
      [backLabel]="'tabs.skillWorkshop' | t"
      [registerHeading]="navigation.focusHeading"
      (back)="navigation.close()"
    >
      <app-workshop-tile data-detail-icon page />
      @if (byline(); as byline) {
        <span data-detail-identity class="sw-byline">{{ byline }}</span>
      }
      @if (archive(); as archive) {
        <app-workshop-action
          data-detail-action
          size="md"
          [label]="
            (archive.archiving ? 'skillWorkshop.viewer.archive' : 'skillWorkshop.viewer.restore')
              | t
          "
          [hint]="archive.archiving ? ('skillWorkshop.viewer.archiveTitle' | t) : undefined"
          [mutation]="archive.mutation"
          [actionKey]="archive.key"
          [destination]="archive.archiving ? 'archived' : 'active'"
          [icon]="archive.archiving ? 'archive' : 'archiveRestore'"
        />
      }
      <app-workshop-load-errors />
      @if (!skill()) {
        <div class="sw-notice">{{ "skillWorkshop.viewer.archivedNotice" | t }}</div>
      } @else if (unused(); as unused) {
        <app-inline-alert tone="warning" role="note">{{
          "skillWorkshop.unused.notice" | t: unused
        }}</app-inline-alert>
      }
      <div class="sw-section">
        <app-settings-segmented-buttons
          class="sw-tabs"
          [label]="'skillWorkshop.tabs.aria' | t"
          [options]="tabs()"
          [value]="store.tab()"
          (valueChange)="store.setTab($event)"
        />
        <div class="sw-detail__body">
          @switch (store.tab()) {
            @case ("instructions") {
              <app-workshop-instructions />
            }
            @case ("files") {
              <app-workshop-files [files]="supportFiles()" />
            }
            @case ("history") {
              <app-workshop-timeline />
            }
          }
        </div>
      </div>
      <dl appWorkshopSkillFacts data-detail-sidebar></dl>
    </app-plugin-detail-shell>
  `,
  styleUrls: ["../../plugins/detail/styles/metadata.css", "../styles/detail.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "sw-detail sw-detail--skill" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopSkillDetail {
  protected readonly store = inject(SkillWorkshopStore);
  protected readonly navigation = inject(WorkshopNavigation);
  protected readonly listHref = pathForRoute("skill-workshop", this.store.context.basePath);

  private readonly target = computed(() => this.store.viewer()?.target);
  protected readonly name = computed(() => this.target()?.name ?? "");
  protected readonly skill = computed(() =>
    this.store.snapshot()?.list.skills.find((skill) => skill.name === this.name()),
  );
  private readonly versions = computed(
    () =>
      this.store.snapshot()?.list.archived.find((skill) => skill.name === this.name())?.versions ??
      [],
  );
  private readonly changes = computed(
    () => this.store.snapshot()?.changes.filter((change) => change.skillName === this.name()) ?? [],
  );

  /** Stays while another file of the same version is open. */
  protected readonly description = linkedSignal<
    {
      readonly name: string;
      readonly versionId?: string;
      readonly read: boolean;
      readonly text?: string;
    },
    string | undefined
  >({
    source: () => {
      const viewer = this.store.viewer();
      const { filePath, versionId } = viewer?.target ?? {};
      const instructions = filePath === "SKILL.md" ? viewer?.result?.content : undefined;
      return {
        name: this.name(),
        versionId,
        read: instructions !== undefined,
        text:
          (versionId ? undefined : this.skill()?.description) ||
          (instructions === undefined ? undefined : instructionsDescription(instructions)),
      };
    },
    computation: ({ name, versionId, read, text }, previous) =>
      text ??
      (!read && previous?.source.name === name && previous.source.versionId === versionId
        ? previous.value
        : undefined),
  });
  protected readonly byline = computed(() => {
    const created = this.changes().findLast((change) => change.action === "create");
    if (created) {
      return t("skillWorkshop.viewer.createdBy", {
        actor: t(`skillWorkshop.changes.actors.${created.actor}`),
      });
    }
    const archivedAt = this.skill() ? undefined : this.versions()[0]?.createdAtMs;
    return archivedAt
      ? t("skillWorkshop.skills.archivedAgo", { time: formatRelativeTimestamp(archivedAt) })
      : null;
  });
  /** The button that archives or restores. While it runs, it stays what it was. */
  protected readonly archive = computed(() => {
    const name = this.name();
    const move = this.store.move();
    const moving = move?.name === name ? move : null;
    const viewer = this.store.viewer();
    const versionId = viewer?.target.versionId;
    const canRestore =
      versionId !== undefined &&
      viewer?.result !== undefined &&
      viewer.current === undefined &&
      this.versions().some((version) => version.id === versionId);
    if (!moving && !this.skill() && !canRestore) {
      return null;
    }
    const archiving = moving ? moving.destination === "archived" : this.skill() !== undefined;
    return {
      archiving,
      key: `${archiving ? "archive" : "restore"}:${name}`,
      mutation: {
        method: archiving
          ? ("skills.workshop.archive" as const)
          : ("skills.workshop.restore" as const),
        name,
      },
    };
  });
  protected readonly unused = computed(() => {
    const skill = this.skill();
    const days = skill && unusedDays(skill, this.changes()[0], this.store.mode());
    return days ? { days: String(days), limit: String(UNUSED_ARCHIVE_DAYS) } : null;
  });

  protected readonly supportFiles = computed(() => {
    const read = this.store.openFiles();
    const live = this.skill()?.files;
    const files = live && (!this.target()?.versionId || read.length === 0) ? live : read;
    return files.filter((file) => file !== "SKILL.md");
  });
  protected readonly tabs = computed(() => {
    const listed = new Set(this.changes().map((change) => change.versionId));
    const older = this.versions().filter((version) => !listed.has(version.id));
    const counts: Record<WorkshopTab, number> = {
      instructions: 0,
      files: this.supportFiles().length,
      history: this.changes().length + older.length,
    };
    return (["instructions", "files", "history"] as const).map((value) => ({
      value,
      label: t(`skillWorkshop.tabs.${value}`),
      count: counts[value] || null,
    }));
  });
}
