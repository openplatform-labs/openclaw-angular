import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { strokeIconData } from "@ui/components/icon-data-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor, type IconName } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerOpenClawIdEnglish);

/**
 * The rows that the OpenClaw ID adds to the identity menu. Their rules are in account-menu.css,
 * which the sidebar loads with the menu.
 */

export const SIGN_IN_ICON = strokeIconData([
  ["path", { d: "m10 17 5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" }],
]);
export const SIGN_OUT_ICON = strokeIconData([
  ["path", { d: "m16 17 5-5-5-5M21 12H9M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" }],
]);

/** Whether the relay reaches this Claw. */
@Component({
  selector: "app-openclaw-id-online",
  imports: [TranslatePipe],
  template: `{{ (online() ? "openclawId.online" : "openclawId.offline") | t }}`,
  host: { class: "sidebar-openclaw-id__pill", "[attr.data-online]": "online()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OnlinePill {
  readonly online = input.required<boolean>();
}

/** Leads on to another dialog. */
@Component({
  selector: "app-openclaw-id-arrow",
  imports: [IconDirective],
  template: `<svg [appIcon]="icon"></svg>`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArrowDetail {
  protected readonly icon = iconFor("arrowRight");
}

/** Text of the menu that nobody can choose. One that needs attention is announced. */
@Component({
  selector: "app-openclaw-id-status-row",
  imports: [IconDirective, OnlinePill],
  template: `
    <span class="nav-item__icon" aria-hidden="true"><svg [appIcon]="data()"></svg></span>
    <span class="sidebar-openclaw-id__lines">
      <span>{{ label() }}</span>
      @if (detail(); as detail) {
        <span class="sidebar-openclaw-id__detail">{{ detail }}</span>
      }
    </span>
    @if (online() !== undefined) {
      <app-openclaw-id-online [online]="online() === true" />
    }
  `,
  host: {
    class: "sidebar-openclaw-id__status",
    "[attr.data-attention]": 'attention() ? "true" : null',
    "[attr.role]": 'attention() ? "status" : null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusRow {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly detail = input<string | null>();
  readonly online = input<boolean>();
  readonly attention = input(false);
  protected readonly data = computed(() => iconFor(this.icon()));
}

/** The address of a Claw with remote access, in the row that copies it. */
@Component({
  selector: "app-openclaw-id-linked-row",
  imports: [IconDirective, OnlinePill, TranslatePipe],
  template: `
    <span class="nav-item__icon" aria-hidden="true"><svg [appIcon]="icons.radio"></svg></span>
    <span class="sidebar-openclaw-id__label">{{ "openclawId.remoteAccessOn" | t }}</span>
    <span class="sidebar-openclaw-id__trailing">
      <app-openclaw-id-online [online]="online()" />
      <span class="sidebar-openclaw-id__copy" aria-hidden="true">
        <span class="sidebar-openclaw-id__copy-a"><svg [appIcon]="icons.copy"></svg></span>
        <span class="sidebar-openclaw-id__copy-b"><svg [appIcon]="icons.check"></svg></span>
      </span>
    </span>
    <span class="sidebar-openclaw-id__detail">{{ hostname() }}</span>
  `,
  host: { class: "sidebar-openclaw-id__linked-content" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkedRow {
  readonly hostname = input.required<string>();
  readonly online = input.required<boolean>();
  protected readonly icons = {
    radio: iconFor("radio"),
    copy: iconFor("copy"),
    check: iconFor("check"),
  };
}

/** The way to sign in, or why this connection has none. */
@Component({
  selector: "app-openclaw-id-sign-in-row",
  imports: [ArrowDetail, IconDirective, TranslatePipe],
  template: `
    <span class="nav-item__icon" aria-hidden="true"><svg [appIcon]="icon"></svg></span>
    <span class="sidebar-openclaw-id__lines">
      <span>{{ "openclawId.signIn" | t }}</span>
      @if (blocker(); as reason) {
        <span class="sidebar-openclaw-id__detail">{{ reason }}</span>
      }
    </span>
    @if (!blocker()) {
      <span class="oc-menu-item__details" aria-hidden="true"><app-openclaw-id-arrow /></span>
    }
  `,
  host: { class: "sidebar-openclaw-id__sign-in-content" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInRow {
  readonly blocker = input<string>();
  protected readonly icon = SIGN_IN_ICON;
}
