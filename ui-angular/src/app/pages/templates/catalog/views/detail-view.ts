import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { FilePreviewDialog } from "../../../../shared/content-views/file-preview-dialog";
import { TemplateArtwork } from "../../../../shared/content-views/template-artwork-view";
import { SettingsPage } from "../../../../shared/settings-kit/settings-page";
import { SettingsSectionHeader } from "../../../../shared/settings-kit/settings-section";
import { iconFor } from "../../../../shared/ui/icons";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import {
  PluginCapabilityRow,
  PluginCapabilitySection,
} from "../../../plugins/detail/capability-section";
import {
  PluginDetailLoadingCards,
  PluginDetailLoadingHero,
} from "../../../plugins/detail/detail-loading";
import { PluginDetailShell } from "../../../plugins/detail/detail-shell";
import { PackageMetadata } from "../../../plugins/detail/package-metadata";
import { PluginPublisher } from "../../../plugins/detail/publisher";
import { PluginInstallAction } from "../../../plugins/lifecycle/plugin-install-action";
import { createTemplateDetail } from "../template-detail";
import { createTemplatePluginView } from "../template-plugin";
import { TemplateAddFeedback } from "./add-feedback";
import { TemplateAutomationDialog } from "./automation-dialog";
import { TEMPLATES_CATALOG } from "./catalog.token";
import { TemplateContentsSkeleton } from "./contents-skeleton";
import { TemplatePersonalityView } from "./personality";
import { TemplatePluginDialog } from "./plugin-dialog";
import { TemplatePluginIcon, TemplatePluginName } from "./plugin-parts";

registerEnglishCatalog(registerTemplatesEnglish);

/** The page of one template: what it contains, its facts and Add. */
@Component({
  selector: "app-template-detail",
  imports: [
    CdsButton,
    FilePreviewDialog,
    IconDirective,
    InlineAlert,
    PackageMetadata,
    PluginCapabilityRow,
    PluginCapabilitySection,
    PluginDetailLoadingCards,
    PluginDetailLoadingHero,
    PluginDetailShell,
    PluginInstallAction,
    PluginPublisher,
    SettingsPage,
    SettingsSectionHeader,
    TemplateAddFeedback,
    TemplateArtwork,
    TemplateAutomationDialog,
    TemplateContentsSkeleton,
    TemplatePersonalityView,
    TemplatePluginDialog,
    TemplatePluginIcon,
    TemplatePluginName,
    TranslatePipe,
  ],
  templateUrl: "./detail-view.html",
  styleUrl: "./detail-view.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateDetailView {
  protected readonly catalog = inject(TEMPLATES_CATALOG);
  protected readonly view = createTemplateDetail(this.catalog);
  protected readonly plugin = createTemplatePluginView(this.catalog);
  protected readonly icons = {
    check: iconFor("check"),
    clock: iconFor("clock"),
    plug: iconFor("plug"),
    sparkles: iconFor("sparkles"),
  };
  protected readonly read = this.catalog.detailRead;
  protected readonly backHref = pathForRoute("templates", this.catalog.basePath);
  protected readonly skill = computed(() => {
    const preview = this.catalog.preview();
    if (!preview) {
      return null;
    }
    const { document, name } = preview;
    return {
      name,
      files:
        document.status === "ready"
          ? [{ path: "SKILL.md", size: "", contents: document.content }]
          : [],
      status: {
        loading: document.status === "loading",
        ...(document.status === "error" ? { error: document.message } : {}),
      },
    };
  });

  protected leave(event: MouseEvent): void {
    handleNavigationClick(event, () => this.catalog.back());
  }
}
