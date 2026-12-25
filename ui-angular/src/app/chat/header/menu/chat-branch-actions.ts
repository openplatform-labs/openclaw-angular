import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type {
  ControlUiSessionBranch,
  ControlUiSessionPullRequestSnapshot,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  type GitHubPublicationView,
  personalGitHubPublicationSelection,
} from "@ui/lib/sessions/github-publication-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import {
  githubPublicationState,
  resolvePublicationAccounts,
} from "../../questions-approvals/delivery/publication";
import { resolveStatusWarning } from "../../questions-approvals/delivery/pull-requests/pull-request-presentation";
import {
  GitHubPublicationAction,
  GitHubPublicationDetails,
} from "../../questions-approvals/delivery/views/github-publication";
import { publicationAccountItems } from "../../questions-approvals/delivery/views/github-publication-accounts";
import { StatusWarning } from "../../questions-approvals/delivery/views/status-warning";
import { presentationSignal } from "../../transcript/view/presentation-signal";

/**
 * Creates the pull request of a branch, with the choice of the account and what is in the way in a
 * menu beside it. Source: ui/src/pages/chat/components/chat-branch-actions.tsx.
 */
@Component({
  selector: "app-chat-branch-actions",
  imports: [
    GitHubPublicationAction,
    GitHubPublicationDetails,
    IconDirective,
    Menu,
    MenuTrigger,
    Spinner,
    StatusWarning,
    TranslatePipe,
  ],
  templateUrl: "./chat-branch-actions.html",
  styleUrls: [
    "../../questions-approvals/delivery/views/styles/publication.css",
    "../../questions-approvals/delivery/views/styles/pull-request-menu.css",
    "./styles/branch-actions.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBranchActions {
  readonly branch = input<ControlUiSessionBranch>();
  readonly branchName = input.required<string>();
  readonly status = input.required<ControlUiSessionPullRequestSnapshot["status"]>();
  readonly publication = input<GitHubPublicationView>();
  readonly presented = input.required<PresentationValue>();
  /** Without one the branch cannot be hidden. */
  readonly dismiss = input<(branch: ControlUiSessionBranch) => void>();

  protected readonly icons = {
    hide: iconFor("eyeOff"),
    more: iconFor("moreHorizontal"),
    warning: iconFor("alertTriangle"),
  };
  protected readonly shown = presentationSignal(() => this.presented());
  protected readonly menu = viewChild(Menu);
  private readonly trigger = viewChild<ElementRef<HTMLElement>>("trigger");
  private readonly caption = viewChild.required<TemplateRef<unknown>>("caption");
  private readonly content = viewChild.required<TemplateRef<unknown>>("content");

  protected readonly menuId = computed(() => this.menu()?.panelId ?? null);
  protected readonly label = computed(() =>
    t("chat.pullRequests.actions", { reference: this.branchName() }),
  );
  protected readonly warning = computed(() => resolveStatusWarning(this.status())?.text);
  private readonly state = computed(() => {
    const publication = this.publication();
    return publication && githubPublicationState(publication);
  });
  protected readonly creating = computed(
    () => this.state() === "requested" || this.state() === "publishing",
  );
  protected readonly warns = computed(() => {
    const state = this.state();
    return state === "failed" || state === "unavailable" || state === "unknown";
  });
  /** The next step needs a look at the details, so the button opens the menu. */
  protected readonly inMenu = computed(() => {
    const publication = this.publication();
    return Boolean(
      publication &&
        publication.result?.status !== "published" &&
        (publication.result ||
          publication.locked ||
          (publication.onPublish &&
            !publication.selection &&
            !publication.options?.shared &&
            personalGitHubPublicationSelection(publication.options))),
    );
  });
  protected readonly stateLabel = computed(() => {
    const publication = this.publication();
    if (this.creating()) {
      return t("chat.pullRequests.creating");
    }
    if (publication && publication.activity !== null) {
      return t(publication.activity === "read" ? "common.loading" : "chat.pullRequests.creating");
    }
    if (this.state() === "unknown") {
      return t("githubPublication.check");
    }
    if (this.warns()) {
      return t("common.retry");
    }
    return t(publication?.result ? "chat.sidePanel.review" : "chat.pullRequests.createPr");
  });

  private readonly accounts = computed(() => {
    const publication = this.publication();
    return publication && resolvePublicationAccounts(publication);
  });
  protected readonly hasActions = computed(() =>
    Boolean(
      this.accounts() ||
        this.inMenu() ||
        this.publication()?.error ||
        (this.branch() && this.dismiss()),
    ),
  );
  protected readonly items = computed((): readonly MenuEntry[] => {
    const accounts = this.accounts();
    const rows = accounts
      ? publicationAccountItems(
          {
            ...accounts,
            rows: accounts.rows.toSorted(
              (a, b) => Number(b.source === "personal") - Number(a.source === "personal"),
            ),
          },
          "labels",
        )
      : [];
    return [
      ...(rows.length
        ? [{ kind: "content", id: "publication-account-label", content: this.caption() } as const]
        : []),
      ...rows,
      { kind: "content", id: "publication-actions", content: this.content() },
    ];
  });

  protected openMenu(): void {
    const trigger = this.trigger();
    if (trigger) {
      this.menu()?.openFrom(trigger.nativeElement);
    }
  }

  protected select(id: string): void {
    if (id === "shared" || id === "personal") {
      this.publication()?.onSelect?.(id);
    }
  }

  protected hide(): void {
    this.menu()?.close();
    const branch = this.branch();
    if (branch) {
      this.dismiss()?.(branch);
    }
  }
}
