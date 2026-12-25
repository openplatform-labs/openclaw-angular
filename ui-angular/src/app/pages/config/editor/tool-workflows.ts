import { asNullableRecord, isRecord } from "@openclaw/normalization-core/record-coerce";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerSettingsEnglish);

export type CodeModeExecutor = "node" | "quickjs";

type WorkflowRow = {
  /** Id for deep links to the row. */
  readonly setting: string;
  readonly title: string;
};
type WorkflowToggle = WorkflowRow & {
  readonly description: string;
  readonly checked: boolean;
  readonly change: (enabled: boolean) => void;
};

export type ToolWorkflows = {
  readonly disabled: boolean;
  readonly codeMode: WorkflowToggle;
  readonly executor: WorkflowRow & {
    /** One line each. */
    readonly description: readonly string[];
    readonly value: CodeModeExecutor;
    readonly options: readonly { readonly value: CodeModeExecutor; readonly label: string }[];
    readonly change: (executor: CodeModeExecutor) => void;
  };
  readonly toolSearch: WorkflowToggle;
};

/** Both are on when the configuration does not mention them. An explicit null is not "on". */
function codeModeEnabled(codeMode: unknown): boolean {
  const enabled = isRecord(codeMode) ? codeMode["enabled"] : codeMode;
  return codeMode === undefined || enabled === true || enabled === "auto";
}

function toolSearchEnabled(toolSearch: unknown): boolean {
  if (!isRecord(toolSearch)) {
    return toolSearch === undefined || toolSearch === true;
  }
  // An object with any option means "on", unless it says otherwise.
  const { enabled } = toolSearch;
  return (enabled ?? Object.keys(toolSearch).some((key) => key !== "enabled")) === true;
}

/** Code Mode and Tool Search. Every change keeps the options that these rows do not show. */
export function readToolWorkflows(input: {
  config: Record<string, unknown> | null;
  disabled: boolean;
  patch: (path: Array<string | number>, value: unknown) => void;
}): ToolWorkflows {
  const tools = asNullableRecord(input.config?.["tools"]);
  const codeMode = tools?.["codeMode"];
  const toolSearch = tools?.["toolSearch"];
  const patch = (key: "codeMode" | "toolSearch", value: Record<string, unknown>) => {
    if (!input.disabled) {
      input.patch(["tools", key], value);
    }
  };
  return {
    disabled: input.disabled,
    codeMode: {
      setting: "tools.codeMode.enabled",
      title: t("configView.toolWorkflows.codeMode"),
      description: t("configView.toolWorkflows.codeModeDescription"),
      checked: codeModeEnabled(codeMode),
      change: (enabled) =>
        patch("codeMode", { ...asNullableRecord(codeMode), enabled: enabled ? "auto" : false }),
    },
    executor: {
      setting: "tools.codeMode.executor",
      title: t("configView.toolWorkflows.executor"),
      description: [
        t("configView.toolWorkflows.executorDescription"),
        t("configView.toolWorkflows.executorQuickjsGuests"),
      ],
      value: asNullableRecord(codeMode)?.["executor"] === "quickjs" ? "quickjs" : "node",
      options: [
        { value: "node", label: t("configView.toolWorkflows.executorNode") },
        { value: "quickjs", label: t("configView.toolWorkflows.executorQuickjs") },
      ],
      change: (executor) =>
        patch("codeMode", {
          ...(isRecord(codeMode) ? codeMode : { enabled: codeMode ?? "auto" }),
          executor,
        }),
    },
    toolSearch: {
      setting: "tools.toolSearch.enabled",
      title: t("configView.toolWorkflows.toolSearch"),
      description: t("configView.toolWorkflows.toolSearchDescription"),
      checked: toolSearchEnabled(toolSearch),
      change: (enabled) => patch("toolSearch", { ...asNullableRecord(toolSearch), enabled }),
    },
  };
}
