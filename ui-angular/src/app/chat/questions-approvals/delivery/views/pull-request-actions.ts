import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { MenuRow } from "../../../../shared/floating/menu-row.directive";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import { Menu, type MenuEntry, type MenuItem } from "../../../../shared/floating/menu";
import { iconFor } from "../../../../shared/ui/icons";
import {
  createPullRequestMenu,
  type PullRequestMenuItem,
  type PullRequestMenuProps,
} from "../pull-requests";
import { ChatCiAutomationPanel, ChatCiDetailsPanel } from "./chat-ci-panels";
import { CheckRollupIcon, ChecksRows } from "./check-status";

const EXTERNAL = {
  target: "_blank",
  rel: "noopener noreferrer",
  attributes: { "data-link-reader-preview": "off" },
} as const;
const OWN_ITEMS: ReadonlySet<string> = new Set<PullRequestMenuItem>([
  "back",
  "checks",
  "monitoring",
  "copy",
  "dismiss",
]);
const isOwnItem = (id: string): id is PullRequestMenuItem => OWN_ITEMS.has(id);

/** The menu of one pull request, with a page for its checks and one for its automations. */
@Component({
  selector: "app-pull-request-actions",
  imports: [
    ChatCiAutomationPanel,
    ChatCiDetailsPanel,
    CheckRollupIcon,
    ChecksRows,
    IconDirective,
    Menu,
    MenuRow,
    MenuTrigger,
  ],
  templateUrl: "./pull-request-actions.html",
  styleUrls: [
    "./styles/pull-request-menu.css",
    "./styles/pull-request-row.css",
    "./styles/pull-request-checks.css",
    "./styles/ci-details.css",
    "./styles/ci-embedded.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PullRequestActions {
  readonly label = input.required<string>();
  /** What the menu is about: a row of the list, and where it is shown. */
  readonly request = input.required<PullRequestMenuProps>();
  readonly gateway = input<ApplicationGateway>();
  readonly sessionKey = input("");
  readonly sessionId = input("");

  readonly dismiss = output();

  protected readonly icons = iconData;
  protected readonly iconFor = iconFor;
  private readonly panel = viewChild.required<Menu>("panel");
  protected readonly menu = createPullRequestMenu({
    props: this.request,
    onDismiss: () => this.dismiss.emit(),
    focusItem: (item) => this.panel().itemElement(item)?.focus(),
  });
  protected readonly blocked = computed(
    () => !this.request().presented || this.request().dismissed === true,
  );
  protected readonly escape = () => this.menu.escape();

  private readonly facts = viewChild.required<TemplateRef<unknown>>("facts");
  private readonly pages = viewChild.required<TemplateRef<unknown>>("pages");
  private readonly back = viewChild.required<TemplateRef<unknown>>("back");
  private readonly checks = viewChild.required<TemplateRef<unknown>>("checks");
  private readonly monitoring = viewChild.required<TemplateRef<unknown>>("monitoring");
  private readonly copyError = viewChild.required<TemplateRef<unknown>>("copyError");

  protected readonly backItem = computed((): MenuItem => ({
    id: "back",
    label: this.menu.view().backLabel,
    closeOnSelect: false,
  }));
  protected readonly checksItem = computed((): MenuItem | undefined => {
    const checks = this.menu.view().checks;
    return checks?.kind === "page"
      ? { id: "checks", label: checks.label, closeOnSelect: false }
      : checks?.kind === "link"
        ? { id: "checks-external", label: checks.label, href: checks.href }
        : undefined;
  });
  protected readonly monitoringItem = computed((): MenuItem => ({
    id: "monitoring",
    label: this.menu.view().monitoringLabel ?? "",
    closeOnSelect: false,
  }));

  protected readonly items = computed((): readonly MenuEntry[] => {
    const view = this.menu.view();
    const group = (id: string, items: readonly MenuEntry[]): MenuEntry => ({
      kind: "group",
      id,
      class: "chat-pr-menu__group",
      items,
    });
    const content = (id: string, template: TemplateRef<unknown>): MenuEntry => ({
      kind: "content",
      id,
      content: template,
    });
    const pages = content("ci-pages", this.pages());
    if (view.page !== "home") {
      const link = view.page === "checks" ? view.checksLink : undefined;
      return [
        content("back", this.back()),
        pages,
        ...(link
          ? [
              group("checks-links", [
                { id: "checks-link", icon: iconData.externalLink, ...link, ...EXTERNAL },
              ]),
            ]
          : []),
      ];
    }
    return [
      ...(view.facts ? [content("facts", this.facts())] : []),
      ...(view.monitoringLabel ? [pages] : []),
      ...(view.checks ? [group("checks-group", [content("checks", this.checks())])] : []),
      group("links", [
        { id: "github", icon: iconData.externalLink, ...view.github, ...EXTERNAL },
        {
          id: "copy",
          label: view.copy.label,
          icon: iconData.link,
          disabled: view.copy.disabled,
          closeOnSelect: false,
        },
        content("copy-error", this.copyError()),
      ]),
      ...(view.monitoringLabel ? [content("monitoring", this.monitoring())] : []),
      group("hide-group", [
        {
          id: "dismiss",
          label: view.dismiss.label,
          icon: iconData.eyeOff,
          disabled: view.dismiss.disabled,
          variant: "danger",
        },
      ]),
    ];
  });

  protected selected(id: string): void {
    if (isOwnItem(id)) {
      this.menu.select(id);
    }
  }
}
