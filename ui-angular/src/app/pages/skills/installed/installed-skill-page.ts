import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { resolveSafeExternalUrl } from "@ui/lib/open-external-url.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { computeSkillReasons, isSkillAvailable } from "@ui/lib/skills-shared.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { PluginDetailShell } from "../../plugins/detail/detail-shell";
import { PluginReadme } from "../../plugins/detail/readme";
import { PluginReadmeWell } from "../../plugins/detail/readme-well";
import type { SkillsPageModel } from "../state/skills-page-state";
import { focusSkillHeading } from "./skill-page-frame";
import {
  SkillEnabledSwitch,
  SkillMonoFact,
  SkillPageSection,
  SkillSecurityFact,
  type SkillSecurityTone,
} from "./skill-page-parts";
import { SkillRequirementList } from "./skill-requirement-list";
import { skillRequirements } from "./skill-requirements";
import { verdictForSkill, verdictStatus } from "./skill-status";
import { SkillTile } from "./skill-tile";

registerEnglishCatalog(registerSkillsBrowserEnglish);

/** The page of an installed skill: what it needs, its card, and where it comes from. */
@Component({
  selector: "app-installed-skill-page",
  imports: [
    Button,
    IconDirective,
    InlineAlert,
    PluginDetailShell,
    PluginReadme,
    PluginReadmeWell,
    RetryAction,
    SettingsStatus,
    SkillEnabledSwitch,
    SkillMonoFact,
    SkillPageSection,
    SkillRequirementList,
    SkillSecurityFact,
    SkillTile,
    TranslatePipe,
  ],
  templateUrl: "./installed-skill-page.html",
  styleUrls: ["../../plugins/detail/styles/metadata.css", "./skill-page.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstalledSkillPage {
  readonly page = input.required<SkillsPageModel>();
  readonly skill = input.required<SkillStatusEntry>();

  protected readonly focusHeading = focusSkillHeading;
  protected readonly external = iconFor("arrowUpRight");
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();

  private readonly link = computed(() => {
    const { clawhub } = this.skill();
    return clawhub?.status === "linked" ? clawhub : null;
  });
  protected readonly linkedOwner = computed(() => {
    const owner = this.link()?.ownerHandle;
    return owner ? `@${owner}` : null;
  });
  private readonly usable = computed(
    () => !this.skill().disabled && isSkillAvailable(this.skill()),
  );
  protected readonly warning = computed(() => {
    const { disabled, missingFiles } = this.skill();
    if (disabled) {
      return null;
    }
    return this.usable()
      ? missingFiles
        ? t("skillsPage.missingFiles")
        : null
      : t("skillsPage.tabs.needsSetup");
  });
  protected readonly invalidLink = computed(() => {
    const { clawhub } = this.skill();
    return clawhub?.status === "invalid" ? formatUiExternalText(clawhub.reason) : null;
  });
  protected readonly missingFiles = computed(() => {
    const { filePath, missingFiles } = this.skill();
    return this.usable() && missingFiles
      ? t(
          missingFiles.count > 1
            ? "skillsPage.moreMissingFilesNotice"
            : "skillsPage.missingFileNotice",
          {
            file: filePath.split(/[\\/]/u).pop() ?? "",
            line: String(missingFiles.first.line),
            target: missingFiles.first.target,
            count: String(missingFiles.count - 1),
          },
        )
      : null;
  });
  protected readonly reasons = computed(() => {
    // Read here, because computeSkillReasons() does not follow a change of the language.
    t("skillsPage.reason");
    return computeSkillReasons(this.skill()).join(", ");
  });
  protected readonly hasRequirements = computed(() => skillRequirements(this.skill()).length > 0);
  protected readonly message = computed(() => {
    const message = this.page().state().skillMessages[this.skill().skillKey];
    return message
      ? {
          tone: message.kind === "error" ? ("danger" as const) : ("success" as const),
          text: formatUiExternalText(message.message),
        }
      : null;
  });

  private readonly cardRead = computed(
    () => this.page().state().skillCardReads[this.skill().skillKey],
  );
  private readonly settledCard = signal<unknown>(undefined);
  protected readonly card = computed(() => {
    const { skillCardContents, skillCardErrors } = this.page().state();
    const { skillKey } = this.skill();
    const content = skillCardContents[skillKey];
    if (content !== undefined) {
      return { status: "ready", content } as const;
    }
    const read = this.cardRead();
    if (read && read !== this.settledCard()) {
      return { status: "loading" } as const;
    }
    const error = skillCardErrors[skillKey];
    return error ? ({ status: "error", error } as const) : ({ status: "none" } as const);
  });

  protected readonly security = computed(() => {
    if (!this.link()) {
      return null;
    }
    const page = this.page();
    const { clawhubVerdicts, clawhubVerdictsError } = page.state();
    const pending = page.verdictsPending();
    const verdict = verdictForSkill(this.skill(), clawhubVerdicts);
    const status = pending ? verdictStatus(null, true) : verdictStatus(verdict, false);
    const tone = (): SkillSecurityTone => {
      if (status.kind !== "warn") {
        return status.kind === "ok" ? "pass" : "unknown";
      }
      return verdict?.securityStatus === "malicious"
        ? "danger"
        : verdict?.securityStatus === "suspicious"
          ? "warning"
          : "unknown";
    };
    const reasons = verdict?.reasons?.length
      ? formatUiExternalText(verdict.reasons.join(", "))
      : null;
    return {
      label: status.label,
      tone: tone(),
      auditHref: resolveSafeExternalUrl(verdict?.securityAuditUrl ?? "", location.href),
      note: clawhubVerdictsError ? (pending ? null : clawhubVerdictsError) : reasons,
    };
  });
  protected readonly package = computed(() => {
    const link = this.link();
    return link
      ? `${link.ownerHandle ? `@${link.ownerHandle}/` : ""}${link.slug}@${link.installedVersion}`
      : null;
  });
  protected readonly source = computed(() => {
    const { bundled, source } = this.skill();
    return bundled && source !== "openclaw-bundled"
      ? `${source} · ${t("skillStatus.bundled")}`
      : source;
  });
  protected readonly homepage = computed(() => {
    const href = resolveSafeExternalUrl(this.skill().homepage ?? "", location.href);
    if (!href) {
      return null;
    }
    const { hostname, pathname } = new URL(href);
    return { href, text: hostname + pathname.replace(/\/$/u, "") };
  });

  constructor() {
    effect(() => {
      const read = this.cardRead();
      void read?.completion.then(() => {
        if (untracked(this.cardRead) === read) {
          this.settledCard.set(read);
        }
      });
    });
  }
}
