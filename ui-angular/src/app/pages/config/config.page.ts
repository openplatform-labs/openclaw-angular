import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { LearnMoreLink } from "../../shared/settings-kit/links";
import { SettingsPageHeader, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { SettingsToggleRow } from "../../shared/settings-kit/settings-toggle-row";
import { ConfigEditorPrelude, ConfigEditorView } from "./editor/config-editor-view";
import { ToolWorkflowsRows } from "./editor/tool-workflows-rows";
import { ConfigPageService } from "./shell/config-page.service";
import { ConfigSectionOutlet } from "./shell/config-section-outlet";

/** The settings pages that edit the configuration of the gateway. */
@Component({
  selector: "openclaw-config-page",
  imports: [
    ConfigEditorPrelude,
    ConfigEditorView,
    ConfigSectionOutlet,
    LearnMoreLink,
    SettingsPageHeader,
    SettingsToggleRow,
    SettingsWorkspace,
    ToolWorkflowsRows,
  ],
  providers: [ConfigPageService],
  template: `
    @if (page.view.header(); as header) {
      <app-settings-page-header [heading]="header.title" [subtitle]="header.subtitle">
        <ng-container ngProjectAs="[data-page-subtitle]">
          @if (header.learnMoreUrl; as url) {
            {{ " " }}<app-learn-more-link [url]="url" />
          }
        </ng-container>
      </app-settings-page-header>
    }
    <app-settings-workspace>
      @let kind = page.view.kind();
      @if (kind === "editor") {
        <app-config-editor [editor]="page.editor" [frame]="page.view.frame()?.kind ?? null">
          @if (page.view.toolWorkflows(); as workflows) {
            <ng-template appConfigEditorPrelude>
              <app-tool-workflows [workflows]="workflows" />
            </ng-template>
          } @else if (page.view.browserLinks(); as row) {
            <ng-template appConfigEditorPrelude>
              <app-settings-toggle-row
                [setting]="row.setting"
                [label]="row.title"
                [checked]="row.checked"
                [disabled]="row.disabled"
                (checkedChange)="row.change($event)"
              />
            </ng-template>
          }
        </app-config-editor>
      } @else {
        <app-config-section [name]="kind" [wide]="kind === 'updates'" />
      }
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigPage {
  readonly routeId = input.required<string>();

  protected readonly page = inject(ConfigPageService);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const route = inject(ROUTE_PAGE);
    route.connect({
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.page.state.configProps().onRetryConfig(),
    });
    // Also while there is no settings page yet, so that the header does not move when it arrives.
    reportShellLayout(() =>
      this.page.view.header()
        ? { settingsPage: true, settingsWide: this.page.view.kind() === "updates" }
        : {},
    );
    this.page.onScrollToTop(() =>
      queueMicrotask(() => {
        host
          .closest(".shell--settings .content")
          ?.scrollTo?.({ top: 0, left: 0, behavior: "instant" });
      }),
    );
  }
}
