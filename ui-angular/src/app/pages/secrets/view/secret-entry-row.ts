import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import overflow from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import { formatRelativeTimestamp } from "@ui/lib/reactive/format.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { removedRowFocus } from "../../../shared/settings-kit/removed-row-focus";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { IconButton } from "../../../shared/ui/icon-button";
import { SecretsPageStore, type SecretStoreEntry } from "../state/secrets-page.store";

/** One entry: its name, what may be shown of it, and a menu with what the user may do. */
@Component({
  selector: "app-secret-entry-row",
  imports: [IconButton, Menu, MenuTrigger, SettingsRow, SettingsStatus, TranslatePipe],
  template: `
    @let item = entry();
    @let secret = item.kind === "secret";
    @let detail = this.detail();
    <app-settings-row class="secrets-store__row" [setting]="setting()">
      <code data-row-label class="secrets-store__name" [title]="item.name">
        @if (secret) {
          {{ item.name }}
        } @else {
          <span class="secrets-store__env-name"
            ><span>{{ item.name.slice(0, nameEnd()) }}</span
            ><span>{{ item.name.slice(nameEnd()) }}</span></span
          >
        }
      </code>
      <span
        data-row-description
        class="secrets-store__meta"
        [class.secrets-store__meta--flow]="secret"
        [class.secrets-store__meta--attributed]="!secret && !!item.updatedBy"
      >
        @if (detail) {
          <span
            class="secrets-store__value"
            [class.secrets-store__value--hosts]="secret"
            [title]="detail"
            >{{ detail }}</span
          >
          <span class="secrets-store__separator" aria-hidden="true">·</span>
        }
        @if (!secret && item.updatedBy) {
          <details class="secrets-store__updated secrets-store__attribution">
            <summary [title]="updated()">
              <time [attr.datetime]="updatedAt().iso">{{ updated() }}</time>
            </summary>
            <span>{{ item.updatedBy }} · {{ updatedAt().full }}</span>
          </details>
        } @else {
          <time
            class="secrets-store__updated"
            [attr.datetime]="updatedAt().iso"
            [title]="updatedAt().full"
            >{{ updated() }}</time
          >
        }
      </span>
      <app-settings-status
        [kind]="secret ? 'muted' : 'warn'"
        [label]="(secret ? 'secretsStore.protectedSecret' : 'secretsStore.agentReadable') | t"
      />
      @if (actions().length > 0) {
        <span class="secrets-store__menu">
          <button
            appIconButton
            class="oc-menu-trigger"
            [size]="28"
            [icon]="more"
            [label]="('secretsStore.actions' | t) + ': ' + item.name"
            [tooltip]="'secretsStore.actions' | t"
            [disabled]="store.busy()"
            [appMenuTrigger]="menu"
          ></button>
          <app-menu
            #menu
            placement="bottom-end"
            [label]="('secretsStore.actions' | t) + ': ' + item.name"
            [items]="actions()"
            (itemSelect)="run($event.detail.id)"
          />
        </span>
      }
    </app-settings-row>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretEntryRow {
  readonly entry = input.required<SecretStoreEntry>();

  protected readonly store = inject(SecretsPageStore);
  protected readonly more = overflow;
  private readonly minute = createVisibleTime(60_000);
  private readonly keepFocus = removedRowFocus(
    ".secrets-store__menu > button, .secrets-store__add",
  );

  protected readonly setting = computed(() => `secretsPage.entries.${this.entry().name}` as const);
  protected readonly detail = computed(() => {
    const entry = this.entry();
    return entry.kind === "env" ? entry.value : entry.allowedHosts?.join(", ");
  });
  /** Where a long name may be cut: its end says more than its middle. */
  protected readonly nameEnd = computed(() => {
    const { name } = this.entry();
    const underscore = name.lastIndexOf("_");
    return underscore > 0 && name.length - underscore <= 16
      ? underscore
      : Math.max(0, name.length - 10);
  });
  protected readonly updatedAt = computed(() => {
    // Every list that arrives is formatted anew, for the time zone the system has by then.
    this.store.entries();
    const { updatedAtMs } = this.entry();
    const format = new Intl.DateTimeFormat(getLocale(), {
      dateStyle: "medium",
      timeStyle: "short",
    });
    return { iso: new Date(updatedAtMs).toISOString(), full: format.format(updatedAtMs) };
  });
  protected readonly updated = computed(() => {
    this.minute();
    const { updatedAtMs, updatedBy } = this.entry();
    const time = formatRelativeTimestamp(updatedAtMs, { fallback: t("common.unknown") });
    return updatedBy ? t("secretsStore.by", { time, name: updatedBy }) : time;
  });
  protected readonly actions = computed((): MenuItem[] => {
    const items: MenuItem[] = [];
    if (this.store.canSet()) {
      items.push({ id: "edit", label: t("secretsStore.edit") });
    }
    if (this.entry().kind === "secret" && this.store.canEditAllowedHosts()) {
      items.push({ id: "hosts", label: t("secretsStore.editAllowedHosts") });
    }
    if (this.store.canDelete()) {
      items.push({ id: "delete", label: t("common.delete"), variant: "danger" });
    }
    return items;
  });

  protected run(action: string): void {
    const entry = this.entry();
    if (action === "hosts" && entry.kind === "secret") {
      this.store.openAllowedHosts(entry);
    } else if (action === "edit") {
      this.store.openEntry(entry);
    } else if (action === "delete") {
      void this.keepFocus(() => this.store.remove(entry));
    }
  }
}
