import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { registerMemoryWikiPanelEnglish } from "@ui/i18n/locales/en-memory-wiki-panel.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MemoryWikiPanelReviewPanel } from "@ui/pages/agents/memory/wiki-resources.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import type { AgentMemory, WikiResource } from "../state/memory-panel";
import { WikiClusters } from "./wiki-clusters";
import {
  describeInsights,
  describeOverview,
  formatCompactDateTime,
  type WikiResult,
} from "./wiki-text";

registerEnglishCatalog(registerMemoryWikiPanelEnglish);

const QUERY_LIMIT = 200;

type ReviewPanel = {
  readonly id: MemoryWikiPanelReviewPanel;
  readonly setting: "agentsPage.memoryWikiPanelInsights" | "agentsPage.memoryWikiPanelWiki";
  readonly title: string;
  readonly explainer: string;
  readonly loading: string;
  readonly resource: WikiResource<unknown>;
  readonly result: () => WikiResult;
  readonly retry: () => void;
};

/** The wiki of an agent: what an import found, the pages, and the text of a page. */
@Component({
  selector: "app-agent-wiki",
  imports: [
    Button,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    RetryAction,
    SearchField,
    SettingsEmpty,
    SettingsNavRow,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
    WikiClusters,
  ],
  templateUrl: "./agent-wiki.html",
  styleUrl: "./agent-wiki.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentWiki {
  readonly memory = input.required<AgentMemory>();

  protected readonly view = computed(() => this.memory().view());
  protected readonly query = signal("");
  private readonly importsValue = computed(() => this.view().imports.value);
  private readonly overviewValue = computed(() => this.view().overview.value);
  private readonly insights = computed(() => describeInsights(this.importsValue()));
  private readonly overview = computed(() => describeOverview(this.overviewValue()));

  protected readonly panels = computed((): ReviewPanel[] => {
    const { hasKnowledge, imports, overview } = this.view();
    const memory = this.memory();
    return [
      {
        id: "insights",
        setting: "agentsPage.memoryWikiPanelInsights",
        title: "memoryWikiPanel.wiki.insightsTab",
        explainer: "memoryWikiPanel.wiki.insightsExplainer",
        loading: "memoryWikiPanel.wiki.loadingInsights",
        resource: imports,
        result: this.insights,
        retry: () => void memory.refreshImports(),
      },
      {
        id: "wiki",
        setting: "agentsPage.memoryWikiPanelWiki",
        title: "memoryWikiPanel.wiki.wikiTab",
        explainer: hasKnowledge
          ? "memoryWikiPanel.wiki.knowledgeExplainer"
          : "memoryWikiPanel.wiki.wikiExplainer",
        loading: "memoryWikiPanel.wiki.loadingWiki",
        resource: overview,
        result: this.overview,
        retry: () => void memory.refreshOverview(),
      },
    ];
  });

  protected readonly expandedIn = {
    insights: (path: string) => this.memory().isExpanded("insights", path),
    wiki: (path: string) => this.memory().isExpanded("wiki", path),
  };

  protected readonly previewMeta = computed(() => {
    const page = this.view().preview?.page;
    return page
      ? page.path + (page.updatedAt ? ` · ${formatCompactDateTime(page.updatedAt)}` : "")
      : "";
  });

  protected edit(query: string): void {
    this.query.set(query.slice(0, QUERY_LIMIT));
  }

  protected submitOnEnter(event: Event, form: HTMLFormElement): void {
    if (event instanceof KeyboardEvent && !event.isComposing) {
      form.requestSubmit();
    }
  }

  protected search(event: Event, field: SearchField): void {
    event.preventDefault();
    const query = this.query().trim();
    if (query) {
      this.memory().openKnowledge(query);
    } else {
      field.focus();
    }
  }
}
