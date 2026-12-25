import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { SidebarAttentionItem } from "@ui/components/sidebar-attention-entries.ts";
import { askBrandLabel } from "@ui/components/theme-brand-label.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import { SidebarAttentionFocusTarget } from "../approvals/sidebar-attention-focus";
import { SidebarDismissButton, SidebarRowHeading } from "./sidebar-notification-card";

registerEnglishCatalog(registerSidebarAttentionEnglish);

@Component({
  selector: "app-sidebar-issue-content",
  imports: [IconDirective, SidebarRowHeading],
  template: `
    <span class="sidebar-issues-panel__icon" aria-hidden="true">
      <svg [appIcon]="icon()"></svg>
    </span>
    <span class="sidebar-issues-panel__content">
      <app-sidebar-row-heading [title]="item().label" [timestampMs]="item().arrivedAtMs" />
      @if (item().meta; as meta) {
        <span class="sidebar-issues-panel__state-row" [attr.title]="item().detail">
          <span class="sidebar-issues-panel__meta-status">{{ meta.status }}</span>
          @if (meta.context; as context) {
            <span aria-hidden="true">·</span>
            <span class="sidebar-issues-panel__meta-context">{{ context }}</span>
          }
        </span>
      } @else {
        <span class="sidebar-issues-panel__state" [attr.title]="item().detail">{{
          item().detail
        }}</span>
      }
    </span>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SidebarIssueContent {
  readonly item = input.required<SidebarAttentionItem>();
  protected readonly icon = computed(() => iconFor(this.item().icon));
}

/** An alert in the inbox: a link to its page, or details with what can be done about it. */
@Component({
  selector: "app-sidebar-issue-item",
  imports: [
    Button,
    SidebarAttentionFocusTarget,
    SidebarDismissButton,
    SidebarIssueContent,
    TranslatePipe,
  ],
  template: `
    @let current = item();
    @let action = current.action;
    @if (action.kind === "navigate") {
      <div [class]="detailsClass()" [attr.data-attention-kind]="current.kind">
        <div class="sidebar-issues-panel__summary sidebar-issues-panel__summary--navigation">
          <a
            appSidebarAttentionFocus="row"
            class="sidebar-issues-panel__navigation-link"
            data-issue-row-focus
            [attr.href]="href()"
            (click)="follow($event)"
          >
            <app-sidebar-issue-content [item]="current" />
          </a>
          @if (dismissible()) {
            <button
              appSidebarDismiss
              [itemLabel]="current.label"
              (dismiss)="dismiss.emit()"
            ></button>
          }
        </div>
      </div>
    } @else {
      <details [class]="detailsClass()" [attr.data-attention-kind]="current.kind">
        <summary
          appSidebarAttentionFocus="row"
          class="sidebar-issues-panel__summary"
          data-issue-row-focus
        >
          <app-sidebar-issue-content [item]="current" />
          @if (dismissible()) {
            <button
              appSidebarDismiss
              [itemLabel]="current.label"
              (dismiss)="dismiss.emit()"
            ></button>
          }
        </summary>
        <div class="sidebar-issues-panel__body">
          @if (facts().length > 0) {
            <ul class="sidebar-issues-panel__facts">
              @for (fact of facts(); track $index) {
                <li>{{ fact }}</li>
              }
            </ul>
          }
          @if (
            action.kind !== "openClawIdStandby" &&
            (action.kind !== "gatewayHealth" || action.canOpenChat)
          ) {
            <div class="sidebar-issues-panel__actions">
              @if (current.inlineAction; as inline) {
                <button
                  appButton
                  appSidebarAttentionFocus
                  type="button"
                  kind="primary"
                  class="sidebar-issues-panel__action sidebar-issues-panel__action--primary"
                  (click)="recover()"
                >
                  {{ inline.label }}
                </button>
              }
              <button
                appButton
                appSidebarAttentionFocus
                type="button"
                class="sidebar-issues-panel__action"
                [class.sidebar-issues-panel__action--primary]="!current.inlineAction"
                [kind]="current.inlineAction ? 'tertiary' : 'primary'"
                (click)="openItem.emit(current)"
              >
                {{ openLabel() }}
              </button>
              @if (action.kind === "gatewayHealth") {
                <button
                  appButton
                  appSidebarAttentionFocus
                  type="button"
                  kind="tertiary"
                  class="sidebar-issues-panel__action"
                  (click)="openItem.emit(repair(current))"
                >
                  {{ "attention.gatewayHealth.repair" | t }}
                </button>
              }
            </div>
          }
        </div>
      </details>
    }
  `,
  styleUrl: "./styles/sidebar-issues-rows.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarIssueItem {
  readonly item = input.required<SidebarAttentionItem>();
  readonly dismissible = input(false, { transform: booleanAttribute });
  readonly navigate = input.required<ApplicationContext["navigate"]>();
  readonly dismiss = output();
  /** Asks for help with the alert, or opens what resolves it. */
  readonly openItem = output<SidebarAttentionItem>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly detailsClass = computed(
    () => `sidebar-issues-panel__details sidebar-issues-panel__details--${this.item().severity}`,
  );
  protected readonly href = computed(() => {
    const { action } = this.item();
    return action.kind === "navigate"
      ? `${pathForRoute(action.routeId, this.context.basePath)}${action.search ?? ""}`
      : null;
  });
  protected readonly facts = computed((): readonly string[] => {
    const { action, detail, label } = this.item();
    switch (action.kind) {
      case "gatewayHealth":
        return action.facts;
      case "askCustodian":
        return action.alert.facts.filter((fact) => fact !== label);
      case "openClawIdBrowserApproval":
      case "openClawIdStandby":
        return detail.split("\n");
      case "openClawIdRecovery":
        return [detail];
      case "navigate":
        return [];
    }
  });
  protected readonly openLabel = computed(() => {
    const { action } = this.item();
    switch (action.kind) {
      case "openClawIdRecovery":
      case "openClawIdBrowserApproval":
        return action.label;
      case "gatewayHealth":
        return t("attention.gatewayHealth.investigate");
      default:
        return askBrandLabel(t);
    }
  });

  protected follow(event: MouseEvent): void {
    const { action } = this.item();
    if (action.kind === "navigate") {
      const { routeId, search } = action;
      handleNavigationClick(event, () => this.navigate()(routeId, search ? { search } : undefined));
    }
  }

  /** Opens the settings with the agent that the alert is about. */
  protected recover(): void {
    const { inlineAction } = this.item();
    if (!inlineAction) {
      return;
    }
    if (inlineAction.agentId) {
      this.context.settingsAgentSelection.set(inlineAction.agentId);
    }
    this.navigate()(inlineAction.routeId, undefined);
  }

  protected repair(item: SidebarAttentionItem): SidebarAttentionItem {
    return item.action.kind === "gatewayHealth"
      ? { ...item, action: { ...item.action, repair: true } }
      : item;
  }
}
