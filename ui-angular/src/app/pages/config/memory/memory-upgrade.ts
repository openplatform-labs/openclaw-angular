import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DocsLink } from "../../../shared/settings-kit/links";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import type { MemoryState } from "./memory-state";

/** Offers to move from Memory Core to Knowledge, and says what became of it. */
@Component({
  selector: "app-memory-upgrade",
  imports: [Button, DocsLink, SettingsGroup, SettingsPage, SettingsRow, TranslatePipe],
  template: `
    @let running = upgrade().running();
    @let offered = upgrade().offered();
    @if (offered || running || upgrade().notice()) {
      <app-settings-page>
        <app-settings-group class="memory-upgrade">
          <app-settings-row
            info
            stacked="narrow"
            [label]="title()"
            [attr.role]="upgrade().notice() ? 'alert' : 'status'"
          >
            <span data-row-description>
              @if (upgrade().notice(); as notice) {
                <span>{{ notice.message }}</span>
              } @else {
                <span>{{ "memoryPage.upgrade.description" | t }}</span>
                <span>{{ "memoryPage.upgrade.importDetails" | t }}</span>
                <span
                  >{{ "memoryPage.upgrade.privateChats" | t }}
                  <app-docs-link [url]="docsUrl">{{
                    "memoryPage.upgrade.guide" | t
                  }}</app-docs-link></span
                >
              }
            </span>
            @if (offered || running) {
              <button
                appButton
                type="button"
                kind="primary"
                [busy]="running"
                [attr.aria-label]="running ? ('memoryPage.upgrade.switching' | t) : null"
                [disabled]="upgrade().disabled() && !running"
                (click)="upgrade().start()"
              >
                {{ action() | t }}
              </button>
            }
          </app-settings-row>
        </app-settings-group>
      </app-settings-page>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemoryUpgrade {
  readonly upgrade = input.required<MemoryState["upgrade"]>();

  protected readonly docsUrl = "https://docs.openclaw.ai/plugins/knowledge";
  protected readonly title = computed(() => {
    const { notice, offered } = this.upgrade();
    const kind = notice()?.kind;
    if (!kind) return t("memoryPage.upgrade.title");
    if (kind === "blocked") return t("memoryPage.upgrade.blocked");
    return t(
      kind === "failed" && offered()
        ? "memoryPage.upgrade.unsuccessful"
        : "memoryPage.upgrade.check",
    );
  });
  /** Stays while it runs, so the button keeps its width. */
  protected readonly action = computed(() =>
    this.upgrade().notice() ? "memoryPage.upgrade.retry" : "memoryPage.upgrade.switch",
  );
}
