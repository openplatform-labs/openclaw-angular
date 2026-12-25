import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatDateMs } from "@ui/lib/format.ts";
import { resolveSafeExternalUrl } from "@ui/lib/open-external-url.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ClawHubSkillDetail } from "@ui/lib/skills/index.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { MiddleTruncated } from "../../../shared/ui/middle-truncated";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { PluginDetailShell } from "../../plugins/detail/detail-shell";
import { PluginReadme } from "../../plugins/detail/readme";
import { PluginReadmeWell } from "../../plugins/detail/readme-well";
import { PluginOfficialBadge } from "../../plugins/parts/plugin-card-parts";
import {
  focusSkillHeading,
  SkillPageAbsent,
  SkillPageLoading,
} from "../installed/skill-page-frame";
import {
  SkillEnabledSwitch,
  SkillPageSection,
  SkillSecurityFact,
} from "../installed/skill-page-parts";
import { installedReference } from "../installed/skill-status";
import { SkillTile } from "../installed/skill-tile";
import type { SkillsPageModel } from "../state/skills-page-state";
import { registrySecurity, splitRegistryName } from "./registry-presentation";

registerEnglishCatalog(registerSkillsBrowserEnglish);
registerEnglishCatalog(registerSkillLibraryEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

/** The page of a skill on ClawHub, to read about it before it is installed. */
@Component({
  selector: "app-clawhub-skill-page",
  imports: [
    Button,
    CdsTag,
    InlineAlert,
    MarkdownView,
    MiddleTruncated,
    PluginDetailShell,
    PluginOfficialBadge,
    PluginReadme,
    PluginReadmeWell,
    RefreshButton,
    SkillEnabledSwitch,
    SkillPageAbsent,
    SkillPageLoading,
    SkillPageSection,
    SkillSecurityFact,
    SkillTile,
    TranslatePipe,
  ],
  templateUrl: "./clawhub-skill-page.html",
  styleUrls: [
    "../../plugins/detail/styles/metadata.css",
    "../installed/skill-page.css",
    "./clawhub-skill-page.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClawHubSkillPage {
  readonly page = input.required<SkillsPageModel>();
  /** How ClawHub names the skill, from the address. */
  readonly reference = input.required<string>();

  protected readonly focusHeading = focusSkillHeading;
  protected readonly icons = { done: checkmark };
  protected readonly changelogOptions = { codeBlockChrome: "none" } as const;

  private readonly read = computed(() => {
    const page = this.page();
    const reference = this.reference();
    // The read starts a moment after the address changed.
    const started = page.state().clawhubDetailRef === reference;
    const { pending, value, error } = page.discovery.detail();
    return started
      ? { reference, pending, value, error }
      : { reference, pending: true, value: null, error: null };
  });
  protected readonly pending = computed(() => this.read().pending);
  protected readonly problem = computed(() => this.read().error);
  /** Stays while it is read again, for example after a reconnect. */
  protected readonly detail = linkedSignal<ReturnType<typeof this.read>, ClawHubSkillDetail | null>(
    {
      source: () => this.read(),
      computation: ({ pending, reference, value }, previous) =>
        pending && previous?.source.reference === reference
          ? previous.value
          : value?.skill
            ? value
            : null,
    },
  ).asReadonly();

  protected readonly name = computed(() => this.detail()?.skill?.displayName ?? this.reference());
  protected readonly nameParts = computed(() => splitRegistryName(this.name()));
  /** The icon of the skill, or else the picture of its publisher. */
  protected readonly picture = computed(() => {
    const { clawhubIconUrls } = this.page().state();
    const { owner, skill } = this.detail() ?? {};
    const icon = skill?.icon ? clawhubIconUrls[skill.icon] : undefined;
    const profile = !icon && owner?.image ? clawhubIconUrls[owner.image] : undefined;
    return { url: icon ?? profile, profile };
  });
  protected readonly owner = computed(() => {
    const owner = this.detail()?.owner;
    if (!owner) {
      return null;
    }
    const handle = owner.handle ? `@${owner.handle}` : null;
    const displayName = owner.displayName ?? null;
    return { handle, displayName, short: splitRegistryName(handle ?? displayName ?? "") };
  });

  /** Whether a skill is installed is told only to those who may see the skills of the workspace. */
  private readonly showsWorkspace = computed(() => {
    const { inventory } = this.page();
    return inventory.shown() && inventory.workspaceVisible();
  });
  private readonly report = computed(() => {
    const { connected, skillsError, skillsReport } = this.page().state();
    return this.showsWorkspace() && connected && !skillsError ? skillsReport : null;
  });
  protected readonly installMessage = computed(() => {
    const message = this.page().state().clawhubInstallMessage;
    return this.showsWorkspace() && message?.ref === this.reference() ? message : null;
  });
  private readonly added = computed(() => this.installMessage()?.kind === "success");
  private readonly installed = computed(
    () => this.added() || Boolean(this.report()?.skills.some((skill) => this.isThis(skill))),
  );
  protected readonly addedSkill = computed(() =>
    this.added()
      ? this.page()
          .inventory.skills()
          .find((skill) => this.isThis(skill))
      : undefined,
  );
  protected readonly toggleError = computed(() => {
    const skill = this.addedSkill();
    const message = skill && this.page().state().skillMessages[skill.skillKey];
    return message?.kind === "error" ? formatUiExternalText(message.message) : null;
  });
  private readonly refreshing = computed(
    () => this.page().state().skillOperation?.kind === "refresh",
  );
  protected readonly canRetryInventory = computed(
    () =>
      this.showsWorkspace() &&
      !this.installed() &&
      (Boolean(this.page().state().skillsError) || this.refreshing()),
  );

  protected readonly action = computed(() => {
    const page = this.page();
    const { skillOperation, skillsLoading } = page.state();
    const reference = this.reference();
    const toWorkspace = page.inventory.shown();
    const adding = skillOperation?.kind === "clawhub" && skillOperation.ref === reference;
    const installed = this.installed();
    const unknown = toWorkspace && !this.report();
    const text = (): string => {
      if (adding) {
        return t("skillsPage.adding");
      }
      if (installed) {
        return t("skillsPage.installed");
      }
      if (!toWorkspace) {
        return t("skillLibrary.import");
      }
      if (!unknown) {
        return t("skillsPage.add");
      }
      return t(
        !this.refreshing() && (skillsLoading || page.inventory.workspaceVisibilityPending())
          ? "common.loading"
          : "skillsPage.installStatusUnavailable",
      );
    };
    return {
      text: text(),
      label:
        !toWorkspace || adding || installed || unknown
          ? undefined
          : t("skillsPage.addNamed", { name: this.name() }),
      primary: !installed && !unknown,
      done: installed,
      busy: adding,
      disabled: !adding && (page.installLocked() || installed || unknown),
      run: () => void page.discovery.install(reference),
    };
  });

  protected readonly card = computed(() => {
    const card = this.detail()?.card;
    return card?.status === "available" && card.content.trim() ? card.content : null;
  });
  protected readonly security = computed(() => {
    const security = this.detail()?.security;
    return security?.status === "available"
      ? {
          ...registrySecurity(security.scanStatus),
          auditHref: resolveSafeExternalUrl(security.virustotalUrl ?? "", location.href),
        }
      : null;
  });
  protected readonly facts = computed(() => {
    const { latestVersion, skill } = this.detail() ?? {};
    return [
      { label: "pluginsPage.version", value: latestVersion?.version },
      {
        label: "pluginsPage.detailUpdated",
        value: skill && formatDateMs(skill.updatedAt, { dateStyle: "medium" }),
      },
      { label: "skillsPage.license", value: latestVersion?.license },
    ].filter(({ value }) => Boolean(value));
  });

  private isThis(skill: SkillStatusEntry): boolean {
    const registry = this.detail()?.registry;
    return Boolean(
      registry &&
      skill.clawhub?.registry === registry &&
      installedReference(skill) === this.reference(),
    );
  }
}
