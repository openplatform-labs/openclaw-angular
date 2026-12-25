import { computed, untracked, type Signal } from "@angular/core";
import type { SessionPermissionMode } from "@openclaw/gateway-protocol";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerPermissionPickerEnglish } from "@ui/i18n/locales/en-permission-picker.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { permissionModeLabel, type PermissionControl } from "../../../pages/chat/session-features";
import type { IconName } from "../../../shared/ui/icons";

registerEnglishCatalog(registerModelControlsEnglish);
registerEnglishCatalog(registerPermissionPickerEnglish);

type PermissionSelection = SessionPermissionMode | null;

const PERMISSION_ICONS = {
  "read-only": "shieldEllipsis",
  guarded: "shieldLock",
  workspace: "shieldCog",
  full: "shieldAlert",
} as const satisfies Record<SessionPermissionMode, IconName>;

const PERMISSION_OPTIONS = [null, "read-only", "guarded", "workspace", "full"] as const;

const DOCS_URL = "https://docs.openclaw.ai/gateway/permission-modes";

export const permissionIcon = (mode: PermissionSelection | undefined): IconName =>
  mode ? PERMISSION_ICONS[mode] : "shieldCheck";

export interface PermissionOption {
  readonly id: "default" | SessionPermissionMode;
  readonly mode: PermissionSelection;
  /** The accessible name. It says why the option is locked. */
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly icon: IconName;
  /** The agent uses this mode by default. */
  readonly badge: string | undefined;
  readonly selected: boolean;
  /** The chosen option is being saved. */
  readonly pending: boolean;
  /** Needs an administrator. */
  readonly locked: boolean;
  readonly disabled: boolean;
  /** Lets everything through. The view warns with its colour. */
  readonly full: boolean;
  /** The digit that chooses it while the menu is open. */
  readonly shortcut: string;
}

export interface PermissionPickerView {
  readonly trigger: {
    /** The mode in effect, also when it comes from the agent. */
    readonly text: string;
    readonly icon: IconName;
    readonly label: string;
    readonly title: string;
    readonly disabledReason: string | undefined;
    readonly disabled: boolean;
    readonly busy: boolean;
    /** The agent decides. */
    readonly inherited: boolean;
    readonly full: boolean;
  };
  readonly heading: string;
  readonly learnMore: {
    readonly label: string;
    readonly href: string;
    readonly target: string;
    readonly rel: string;
  };
  readonly options: readonly PermissionOption[];
  /** The running turn keeps its mode. */
  readonly note: string | undefined;
}

const agentDefaultLabel = (defaultMode: SessionPermissionMode | undefined) =>
  defaultMode
    ? t("chat.permissionControls.agentDefaultWithMode", { mode: permissionModeLabel(defaultMode) })
    : t("chat.permissionControls.agentDefault");

/** Somebody who was invited to the session can only make the mode of the invitation tighter. */
const isOffered = ({ participant, mode: current }: PermissionControl, mode: PermissionSelection) =>
  !participant || mode === "read-only" || (mode === "guarded" && current !== "read-only");

function permissionOption(
  control: PermissionControl,
  mode: PermissionSelection,
  index: number,
): PermissionOption {
  const { defaultMode, pending } = control;
  const selected = (control.mode ?? null) === mode;
  const locked = mode === "full" && !control.canSelectFull;
  const label = mode ? permissionModeLabel(mode) : agentDefaultLabel(defaultMode);
  return {
    id: mode ?? "default",
    mode,
    label: locked ? `${label}. ${t("chat.permissionControls.fullRequiresAdmin")}` : label,
    title: mode ? permissionModeLabel(mode) : t("chat.permissionControls.agentDefault"),
    description: locked
      ? t("chat.permissionControls.requiresAdmin")
      : mode
        ? t(`chat.permissionControls.modes.${mode}.description`)
        : t("chat.permissionControls.defaultDescription"),
    icon: permissionIcon(mode),
    badge: mode && mode === defaultMode ? t("chat.permissionControls.default") : undefined,
    selected,
    pending: selected && pending,
    locked,
    disabled: control.disabled || pending || locked,
    full: mode === "full" || (mode === null && defaultMode === "full"),
    shortcut: String(index + 1),
  };
}

export function resolvePermissionPicker(control: PermissionControl): PermissionPickerView {
  const { mode, defaultMode, disabledReason } = control;
  const inEffect = mode ?? defaultMode;
  return {
    trigger: {
      text: permissionModeLabel(inEffect),
      icon: permissionIcon(inEffect),
      label: `${t("chat.permissionControls.label")}: ${permissionModeLabel(mode, defaultMode)}`,
      title: disabledReason ?? t("chat.permissionControls.help"),
      disabledReason,
      disabled: control.disabled,
      busy: control.pending,
      inherited: !mode,
      full: inEffect === "full",
    },
    heading: t("chat.permissionControls.label"),
    learnMore: {
      label: t("common.learnMore"),
      href: DOCS_URL,
      target: EXTERNAL_LINK_TARGET,
      rel: buildExternalLinkRel(),
    },
    options: PERMISSION_OPTIONS.filter((option) => isOffered(control, option)).map(
      (option, index) => permissionOption(control, option, index),
    ),
    note: control.appliesNextTurn ? t("chat.permissionControls.appliesNextTurn") : undefined,
  };
}

export interface PermissionPicker {
  readonly view: Signal<PermissionPickerView>;
  /** The menu stays open until the choice is saved or refused. */
  select(id: PermissionOption["id"]): void;
  /** For keys pressed in the open menu or on its trigger. True for a digit that chose a mode. */
  keydown(event: KeyboardEvent): boolean;
}

/** Port of ui/src/pages/chat/components/chat-permission-picker{,-content}.tsx. */
export function createPermissionPicker(options: {
  readonly control: Signal<PermissionControl>;
  readonly open: () => boolean;
  readonly close: () => void;
}): PermissionPicker {
  const { control, close } = options;
  const view = computed(() => resolvePermissionPicker(control()));
  const choose = ({ mode }: PermissionOption) => {
    const current = control();
    if (current.disabled || current.pending || (mode === "full" && !current.canSelectFull)) {
      return;
    }
    if (mode === (current.mode ?? null)) {
      close();
      return;
    }
    // The owner of the control reports a refusal and returns to the saved mode.
    void current.select(mode).then(close, close);
  };
  return {
    view,
    select: (id) =>
      untracked(() => {
        const option = view().options.find((entry) => entry.id === id);
        if (option) {
          choose(option);
        }
      }),
    keydown: (event) =>
      untracked(() => {
        if (
          !options.open() ||
          event.isComposing ||
          event.keyCode === 229 ||
          event.defaultPrevented
        ) {
          return false;
        }
        const option = view().options.find((entry) => entry.shortcut === event.key);
        if (!option || option.disabled) {
          return false;
        }
        event.preventDefault();
        event.stopPropagation();
        choose(option);
        return true;
      }),
  };
}
