import { lazyComponent } from "../../shared/content-views/lazy-component";

/*
 * The parts of the page that load when they are first needed. <app-chat-import-boundary> draws them
 * with the inputs that are named here.
 */

/** One template with its dialogs. It injects TEMPLATES_CATALOG. */
export const detailView = lazyComponent(() =>
  import("./catalog/views/detail-view").then((m) => m.TemplateDetailView),
);

/** The review of an archive before it is imported. Inputs: upload, chooseFile. */
export const importDialog = lazyComponent(() =>
  import("./import/views/import-dialog").then((m) => m.TemplateImportDialog),
);

/** The card of a template draft in a chat. Input: flow (TemplateCreator). */
export const creatorReview = lazyComponent(() =>
  import("./creator/views/creator-review-view").then((m) => m.TemplateCreatorReviewView),
);
