import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { FilePreviewDocument } from "../../../../shared/content-views/file-preview-document";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { Button } from "../../../../shared/ui/button";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { TemplateRow } from "../../parts/template-row";
import { TemplateSteps } from "../../parts/template-steps";
import { createTemplatePreview } from "../template-preview";
import { TemplateAddFeedback } from "./add-feedback";
import { TemplateAutomationDialog } from "./automation-dialog";
import { TEMPLATES_CATALOG } from "./catalog.token";
import { TemplateContentsSkeleton } from "./contents-skeleton";
import { TemplatePluginDialog } from "./plugin-dialog";
import { TemplatePluginIcon, TemplatePluginName } from "./plugin-parts";
import { TemplateWorkspaceFilesView } from "./workspace-files";

registerEnglishCatalog(registerTemplatesEnglish);

/** The contents of a template in steps, with Add below them. */
@Component({
  selector: "app-template-preview",
  imports: [
    Button,
    CdsButton,
    FilePreviewDocument,
    IconButton,
    InlineAlert,
    ModalActions,
    TemplateAddFeedback,
    TemplateAutomationDialog,
    TemplateContentsSkeleton,
    TemplatePluginDialog,
    TemplatePluginIcon,
    TemplatePluginName,
    TemplateRow,
    TemplateSteps,
    TemplateWorkspaceFilesView,
    TranslatePipe,
  ],
  templateUrl: "./preview-view.html",
  styleUrls: ["../../../plugins/detail/styles/capabilities.css", "./preview-view.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePreviewView {
  protected readonly catalog = inject(TEMPLATES_CATALOG);
  protected readonly view = createTemplatePreview(this.catalog);
  protected readonly read = this.catalog.detailRead;
  protected readonly close = iconFor("x");
  protected readonly addText = computed(() =>
    t(this.catalog.applying() ? "templatesCatalog.adding" : "templatesCatalog.add"),
  );
}
