import type { CronJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { buildCronViewProps } from "@ui/pages/cron/view-props.ts";
import type { CronModelRead } from "./cron-page-presentation";
import type { CronPage } from "./cron-page-state";

registerEnglishCatalog(registerCronEnglish);

type SourcePage = Parameters<typeof buildCronViewProps>[0];
type SourceView = ReturnType<typeof buildCronViewProps>;

export type CronPanelMode = "overview" | "create" | "job";

/** Everything the automations page shows, plus the `on...` actions. */
export type CronPageView = Omit<SourceView, "reads" | "getActionRetired"> & {
  mode: CronPanelMode;
  /** The model catalog read of the open editor. */
  modelRead: CronModelRead;
  /** Unlike `canManage`, this is about creating, whatever is open. */
  canCreate: boolean;
  canManageJob: (job: CronJob) => boolean;
};

/** Call inside a computed: it tracks the page, its inventories and the locale. */
export function buildCronPageView(page: CronPage): CronPageView {
  const source: SourcePage = {
    ...page,
    // Suspense inputs of the Solid view; `modelRead` replaces them.
    reads: { models: () => null, modelRequest: () => null },
    getActionRetired: () => Promise.resolve(),
  };
  const {
    reads: _reads,
    getActionRetired: _getActionRetired,
    ...view
  } = buildCronViewProps(source);
  return {
    ...view,
    // Spreading `actions` reads its getter; name it so the contract stays visible here.
    onAcceptTransfer: page.actions.onAcceptTransfer,
    mode: view.editingJob ? "job" : view.createOpen ? "create" : "overview",
    modelRead: page.modelRead(),
    canCreate: page.canCreateCron(),
    canManageJob: page.canManageJob,
  };
}
