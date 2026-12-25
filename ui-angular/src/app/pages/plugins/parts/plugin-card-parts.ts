import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { installedState } from "@ui/pages/plugins/plugin-overview-previews.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerPluginManagementEnglish);

export type InstalledPluginState = NonNullable<ReturnType<typeof installedState>>;

const STATES = {
  enabled: { label: "pluginsPage.enabled", word: "pluginsPage.enabled", kind: "ok" },
  disabled: { label: "pluginsPage.disabled", word: "pluginsPage.disabled", kind: "muted" },
  "needs-setup": {
    label: "pluginsPage.setupRequiredNotice",
    word: "pluginsPage.needsSetup",
    kind: "warn",
  },
  error: {
    label: "pluginsPage.needsAttention",
    word: "pluginsPage.needsAttention",
    kind: "danger",
  },
} as const satisfies Record<InstalledPluginState, { label: string; word: string; kind: string }>;

/** The state of an installed plugin on its card: a dot, with a word only where it needs one. */
@Component({
  selector: "app-plugin-state-status",
  imports: [SettingsStatus],
  template: `<app-settings-status
    role="img"
    [kind]="view().kind"
    [label]="view().word"
    [attr.aria-label]="view().name"
    [attr.title]="view().label"
  />`,
  host: { class: "plugin-catalog-card__status", "[attr.data-plugin-state]": "state()" },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginStateStatus {
  readonly state = input.required<InstalledPluginState>();
  /** "Installed", in a list where most plugins are not. */
  readonly showInstalled = input(false, { transform: flag });
  protected readonly view = computed(() => {
    const state = STATES[this.state()];
    const label = t(state.label);
    const word = this.showInstalled()
      ? t("pluginsPage.installed")
      : this.state() === "needs-setup"
        ? t(state.word)
        : "";
    return { kind: state.kind, label, word, name: word ? `${word} (${label})` : label };
  });
}

/** The state of an installed plugin as a word, for a row of the settings. */
@Component({
  selector: "app-plugin-state-word",
  imports: [SettingsStatus, TranslatePipe],
  template: `<app-settings-status
    [kind]="view().kind"
    [label]="view().word | t"
    [attr.title]="view().label | t"
  />`,
  host: { class: "plugins-settings-row__status", "[attr.data-plugin-state]": "state()" },
  styles: `
    :host {
      display: flex;
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginStateWord {
  readonly state = input.required<InstalledPluginState>();
  protected readonly view = computed(() => STATES[this.state()]);
}

@Component({
  selector: "app-plugin-official-badge",
  imports: [IconDirective],
  template: `<svg [appIcon]="icon"></svg>`,
  host: {
    class: "plugin-official-badge",
    role: "img",
    "[attr.aria-label]": "label()",
    "[attr.title]": "label()",
  },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      color: var(--muted);
    }

    svg {
      width: var(--plugin-badge-size, 13px);
      height: var(--plugin-badge-size, 13px);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginOfficialBadge {
  protected readonly label = computed(() => t("pluginsPage.official"));
  protected readonly icon = iconFor("badgeCheck");
}

/** The publisher on ClawHub. Draws nothing without a name. */
@Component({
  selector: "app-plugin-author",
  template: `
    @if (handle(); as handle) {
      <a
        class="plugin-card-author plugin-card-author--linked"
        [href]="'https://clawhub.ai/' + encode(handle)"
        [target]="target"
        [rel]="rel"
        >{{ "@" + handle }}</a
      >
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      min-width: 0;

      &:empty {
        display: none;
      }
    }

    a {
      align-content: center;
      min-width: 24px;
      min-height: var(--plugin-author-height, 24px);
      overflow: hidden;
      color: var(--muted);
      font-size: var(--plugin-author-size, var(--control-ui-text-xs));
      line-height: 1.3;
      text-decoration: none;
      text-overflow: ellipsis;
      white-space: nowrap;

      &:hover {
        color: var(--text-strong);
        text-decoration: underline;
        text-underline-offset: 2px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginAuthor {
  readonly author = input.required<string | undefined>();
  protected readonly handle = computed(() => this.author()?.replace(/^@+/u, ""));
  protected readonly encode = encodeURIComponent;
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
}
