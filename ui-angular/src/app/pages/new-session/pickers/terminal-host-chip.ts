import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { TerminalHostIcon } from "./picker-icons";
import { SessionPicker } from "./session-picker";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const content = lazyComponent(() =>
  retryControlUiImport(() => import("./terminal-host-picker-content")).then(
    (module) => module.TerminalHostPickerContent,
  ),
);

/** The computer on which a terminal program such as Claude Code starts. */
@Component({
  selector: "app-new-session-terminal-host-chip",
  imports: [SessionPicker, TerminalHostIcon, TranslatePipe],
  template: `
    @if (view(); as view) {
      @if (view === "unavailable") {
        <span #status class="new-session-page__catalog-unavailable" role="status">{{
          "newSession.nativeHostsUnavailable" | t
        }}</span>
      } @else {
        <app-session-picker
          kind="where"
          [label]="('newSession.where' | t) + ': ' + view.label"
          [value]="view.label"
          [triggerTitle]="view.label"
          [params]="params()"
          [content]="content"
          [contentInputs]="{ params: params(), hosts: view.hosts }"
        >
          <app-terminal-host-icon pickerIcon [host]="view.selected" />
        </app-session-picker>
      }
    }
  `,
  styleUrl: "./styles/trigger.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionTerminalHostChip {
  readonly params = input.required<NewSessionPlaceControlsOptions>();

  private readonly status = viewChild<ElementRef<HTMLElement>>("status");
  private readonly picker = viewChild(SessionPicker);
  protected readonly content = content;
  /** Null when there is nothing to choose. */
  protected readonly view = computed(() => {
    const { data, place } = this.params();
    const hosts = data?.terminalHosts;
    const selected = hosts?.find((host) => host.hostId === place.terminalHostId);
    if (!hosts || (hosts.length === 1 && selected && !place.terminalOnNode)) {
      return null;
    }
    return hosts.length === 0
      ? ("unavailable" as const)
      : { hosts, selected, label: selected?.label ?? t("newSession.chooseNativeHost") };
  });

  elements(): readonly HTMLElement[] {
    const status = this.status()?.nativeElement;
    return status ? [status] : (this.picker()?.elements() ?? []);
  }
}
