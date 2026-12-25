import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import {
  SESSION_SEARCH_SCOPE,
  SESSIONS_PAGE_DEFAULT_LIMIT,
} from "@ui/lib/sessions/session-requests.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SelectPicker } from "../../../shared/select/select-picker";
import type { CronProps } from "../cron-props";
import { CronFieldRow, CronSelect } from "../form/cron-fields";
import { errorIdForField, inputIdForField } from "../form/form-fields";
import { createCronSessionTargetLabel } from "../state";
import { hasExplicitFormDelivery } from "../state/delivery-conversations";

type Conversation = { readonly value: string; readonly label: string };
type Directory = {
  readonly agentId: string;
  readonly conversations: readonly Conversation[];
  readonly hasMore: boolean;
  readonly failed: boolean;
};

const SEARCH_DELAY_MS = 150;
const SESSION = "session:";

/** The conversation an automation runs in, and the one that hears about it. */
@Component({
  selector: "app-cron-conversation-fields",
  imports: [CronFieldRow, CronSelect, SelectPicker, TranslatePipe],
  template: `
    @if (searchable()) {
      <div class="cron-conversation-search">
        <input
          #field
          type="search"
          class="settings-input"
          data-test-id="cron-conversation-search"
          [attr.aria-label]="'cron.form.searchConversations' | t"
          [placeholder]="'cron.form.searchConversations' | t"
          [value]="query() ?? ''"
          (input)="search(field.value)"
        />
        @if (directory()?.failed) {
          <span class="cron-help" role="status">{{
            "cron.form.conversationSearchFailed" | t
          }}</span>
        }
      </div>
    }
    <app-cron-select
      field="sessionTarget"
      quietHelp
      [props]="props()"
      [label]="'cron.form.runsIn' | t"
      [help]="props().form.payloadKind === 'script' ? null : ('cron.form.sessionHelp' | t)"
      [options]="runsInOptions()"
    />
    @if (choosesSource() || canReport()) {
      <app-cron-field-row
        [label]="reportLabel()"
        [controlId]="reportId()"
        [required]="choosesSource()"
        [help]="(choosesSource() ? 'cron.form.recentChatSourceHelp' : 'cron.form.reportToHelp') | t"
        [error]="sourceError()"
        [errorId]="sourceErrorId"
      >
        <openclaw-select-picker
          [triggerId]="reportId()"
          [label]="reportLabel()"
          [value]="reportValue()"
          [options]="reportOptions()"
          [invalid]="!!sourceError()"
          [describedBy]="sourceError() ? sourceErrorId : undefined"
          (valueChange)="chooseReport($event)"
        />
      </app-cron-field-row>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .cron-conversation-search {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      padding: var(--space-2) var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronConversationFields {
  readonly props = input.required<CronProps>();

  protected readonly sourceErrorId = errorIdForField("recentChatSource");
  private readonly targetLabel = createCronSessionTargetLabel();
  private readonly form = computed(() => this.props().form);
  private readonly creates = computed(() => this.props().mode === "create");
  private readonly target = computed(() => this.form().sessionTarget);
  private readonly linkedKey = computed(() => this.form().sessionKey);
  private readonly isAgentTurn = computed(() => this.form().payloadKind === "agentTurn");
  private readonly canLinkReport = computed(() => {
    const { canLinkReport } = this.props();
    const form = this.form();
    return Boolean(
      this.creates() &&
      canLinkReport &&
      form.sessionTarget !== "main" &&
      form.sessionTarget !== "current" &&
      (this.isAgentTurn() || form.payloadLocked) &&
      (form.deliveryMode === "none" || form.deliveryMode === "announce") &&
      !hasExplicitFormDelivery(form),
    );
  });

  private readonly sessions = computed(() =>
    this.props().connected ? this.props().sessions : undefined,
  );
  private readonly agentId = computed(() => this.props().conversationAgentId);
  private readonly includeGlobal = computed(() => this.props().agentsList?.scope === "global");
  private readonly needsDirectory = computed(() => this.isAgentTurn() || this.canLinkReport());
  private readonly filter = signal<{ agentId: string | undefined; query: string } | null>(null);
  protected readonly query = computed(() => {
    const filter = this.filter();
    return filter && filter.agentId === this.agentId() ? filter.query : undefined;
  });
  private readonly term = computed(() => this.query()?.trim() ?? "");
  private readonly read = signal<Directory | null>(null);
  /** The last answer stays while the next one for the same agent is on its way. */
  protected readonly directory = computed(() => {
    const read = this.read();
    return this.needsDirectory() && this.sessions() && read?.agentId === this.agentId()
      ? read
      : null;
  });
  private readonly conversations = computed(() => this.directory()?.conversations ?? []);
  protected readonly searchable = computed(() => {
    const directory = this.directory();
    return Boolean(directory?.hasMore || directory?.failed || this.query() !== undefined);
  });

  private readonly executionKey = computed(() =>
    this.target().startsWith(SESSION) ? this.target().slice(SESSION.length) : "",
  );
  private readonly executionName = computed(() => {
    const target = this.target();
    const label = this.targetLabel(target);
    return label === target ? undefined : label;
  });
  /** Conversations of the form that the directory does not show and whose names are not known. */
  private readonly unknownKeys = computed(
    () => {
      const rows = this.conversations();
      return [
        ...new Set([this.executionName() ? "" : this.executionKey(), this.linkedKey()]),
      ].filter((key) => key && !rows.some((row) => row.value === key));
    },
    { equal: (a, b) => a.length === b.length && a.every((key, index) => key === b[index]) },
  );
  private readonly knownNames = signal<ReadonlyMap<string, string>>(new Map());

  protected readonly runsInOptions = computed(() => {
    const target = this.target();
    const { payloadKind } = this.form();
    return [
      ...(payloadKind === "command" ? [] : [{ value: "main", label: t("cron.form.mainSession") }]),
      { value: "isolated", label: t("cron.form.isolatedSession") },
      ...(target === "current" || (this.isAgentTurn() && (this.creates() || this.linkedKey()))
        ? [{ value: "current", label: t("cron.form.currentSession") }]
        : []),
      ...(this.isAgentTurn() || target.startsWith(SESSION)
        ? this.choices(this.executionKey(), this.executionName())
        : []),
    ];
  });

  /** An automation that reads a recent chat has to know which one. */
  protected readonly choosesSource = computed(() => this.creates() && this.target() === "current");
  protected readonly canReport = computed(
    () =>
      this.canLinkReport() &&
      Boolean(this.conversations().length || this.linkedKey() || this.query()),
  );
  protected readonly reportId = computed(() =>
    this.choosesSource() ? inputIdForField("recentChatSource") : "cron-report-to",
  );
  protected readonly reportLabel = computed(() =>
    t(this.choosesSource() ? "cron.form.recentChatSource" : "cron.form.reportTo"),
  );
  protected readonly sourceError = computed(() =>
    this.choosesSource() ? this.props().fieldErrors.recentChatSource : undefined,
  );
  protected readonly reportValue = computed(() =>
    !this.choosesSource() && this.form().deliveryMode === "none"
      ? "none"
      : `${SESSION}${this.linkedKey()}`,
  );
  protected readonly reportOptions = computed(() => {
    const linkedKey = this.linkedKey();
    const fixed = !this.choosesSource()
      ? [
          { value: "none", label: t("cron.form.noneInternal") },
          { value: SESSION, label: t("cron.form.defaultDestination") },
        ]
      : linkedKey
        ? []
        : [{ value: SESSION, label: t("cron.form.chooseConversation"), disabled: true }];
    return [...fixed, ...this.choices(linkedKey)];
  });

  constructor() {
    let lastTerm = "";
    effect((onCleanup) => {
      const sessions = this.sessions();
      const agentId = this.agentId();
      const includeGlobal = this.includeGlobal();
      const search = this.term();
      if (!sessions || !agentId || !this.needsDirectory()) return;
      let current = true;
      const apply = (directory: Omit<Directory, "agentId">) => {
        if (current) this.read.set({ agentId, ...directory });
      };
      const load = () =>
        untracked(() =>
          sessions.list({
            ...SESSION_SEARCH_SCOPE,
            agentId,
            includeGlobal,
            includeDerivedTitles: true,
            rowMode: "compact",
            search,
            limit: SESSIONS_PAGE_DEFAULT_LIMIT,
          }),
        ).then(
          (result) =>
            apply({
              conversations: (result?.sessions ?? []).map((row) => ({
                value: row.key,
                label: resolveSessionDisplayName(row.key, row),
              })),
              hasMore: Boolean(result?.hasMore),
              failed: false,
            }),
          () => apply({ conversations: [], hasMore: false, failed: true }),
        );
      const typed = search !== lastTerm;
      lastTerm = search;
      const timer = setTimeout(() => void load(), typed ? SEARCH_DELAY_MS : 0);
      onCleanup(() => {
        current = false;
        clearTimeout(timer);
      });
    });

    effect((onCleanup) => {
      const sessions = this.sessions();
      const agentId = this.agentId();
      const keys = this.unknownKeys();
      if (!sessions || keys.length === 0) return;
      let current = true;
      onCleanup(() => {
        current = false;
      });
      void Promise.all(
        keys.map(async (key) => {
          const details = await sessions
            .describe({ key, agentId, includeDerivedTitles: true })
            .catch(() => null);
          return [
            key,
            details?.session ? resolveSessionDisplayName(key, details.session) : key,
          ] as const;
        }),
      ).then((names) => {
        if (current) this.knownNames.set(new Map(names));
      });
    });
  }

  protected search(query: string): void {
    this.filter.set({ agentId: this.agentId(), query });
  }

  protected chooseReport(value: string): void {
    const { onFormChange } = this.props();
    if (this.choosesSource()) {
      onFormChange({ sessionKey: value.slice(SESSION.length) });
    } else if (value === "none") {
      onFormChange({ deliveryMode: "none", sessionKey: "" });
    } else {
      onFormChange({ deliveryMode: "announce", sessionKey: value.slice(SESSION.length) });
    }
  }

  /** The found conversations and the chosen one. Equal names also show the key. */
  private choices(selected: string, selectedName?: string) {
    const rows = this.conversations();
    const options =
      selected && !rows.some((row) => row.value === selected)
        ? [
            { value: selected, label: selectedName ?? this.knownNames().get(selected) ?? selected },
            ...rows,
          ]
        : rows;
    const counts = new Map<string, number>();
    for (const { label } of options) counts.set(label, (counts.get(label) ?? 0) + 1);
    return options.map(({ value, label }) => ({
      value: `${SESSION}${value}`,
      label,
      description: counts.get(label)! > 1 ? value : undefined,
    }));
  }
}
