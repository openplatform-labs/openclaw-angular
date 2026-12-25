import { t } from "@ui/lib/reactive/i18n.ts";
import type { MenuIcon, MenuItem } from "../../../shared/floating/menu";
import type { UsagePageStore } from "../state/usage-page.store";

export function exportItems(
  store: Pick<UsagePageStore, "export" | "report">,
  icon?: MenuIcon,
): MenuItem[] {
  const can = store.report.canExport();
  return [
    {
      id: "sessions-csv",
      label: t("usage.export.sessionsCsv"),
      icon,
      disabled: !can.sessionsCsv,
      onSelect: () => store.export("sessions-csv"),
    },
    {
      id: "daily-csv",
      label: t("usage.export.dailyCsv"),
      icon,
      disabled: !can.dailyCsv,
      onSelect: () => store.export("daily-csv"),
    },
    {
      id: "json",
      label: t("usage.export.json"),
      icon,
      disabled: !can.json,
      onSelect: () => store.export("json"),
    },
  ];
}
