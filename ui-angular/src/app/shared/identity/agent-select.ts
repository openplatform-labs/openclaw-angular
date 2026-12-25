import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { AgentIdentityResult } from "@ui/api/types.ts";
import type { AgentSelectOption } from "@ui/components/agent-select-types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { MenuHeading } from "../floating/menu-heading";
import { PickerHeader, PickerLeading, SelectPicker } from "../select/select-picker";
import { AgentAvatar } from "./agent-avatar";

export type { AgentSelectOption };

/** The agents whose avatars are in the document. */
class ShownAgents {
  readonly ids = signal<readonly string[]>([]);

  add(id: string): () => void {
    this.ids.update((ids) => [...ids, id]);
    return () => this.ids.update((ids) => ids.toSpliced(ids.indexOf(id), 1));
  }
}

@Directive({ selector: "[appShownAgent]" })
class ShownAgent {
  readonly appShownAgent = input.required<string | undefined>();

  constructor() {
    const shown = inject(ShownAgents);
    effect((onCleanup) => {
      const id = this.appShownAgent();
      if (id) {
        onCleanup(untracked(() => shown.add(id)));
      }
    });
  }
}

/**
 * Chooses an agent out of a list with their avatars. `agentTreeOptions()` makes the options.
 *
 *     <openclaw-agent-select [label]="'agentScope.label' | t" [options]="options()"
 *       [value]="agentId()" [identities]="identities()" (valueChange)="choose($event)" />
 *
 * `value` belongs to the parent, and `""` means that nothing is chosen, unless an option has it.
 * An agent that is gone stays selected with its id. `variant="compact"` is a quiet pill.
 */
@Component({
  selector: "openclaw-agent-select",
  imports: [AgentAvatar, MenuHeading, PickerHeader, PickerLeading, SelectPicker, ShownAgent],
  template: `
    <openclaw-select-picker
      searchable
      phoneSheet
      menuClass="agent-select__menu"
      partClass="agent-select"
      [label]="menuLabel() || label() || current().label"
      [options]="choices()"
      [value]="value() === '' && !current().option ? null : value()"
      [placeholder]="current().label"
      [disabled]="isDisabled()"
      [loading]="loading()"
      [invalid]="invalid()"
      [describedBy]="describedBy()"
      [triggerId]="triggerId()"
      [triggerLabel]="triggerLabel()"
      [showOptionTooltips]="false"
      (valueChange)="choose($event)"
      (opened)="opened.emit()"
      (closed)="closed.emit()"
    >
      @if (menuLabel(); as heading) {
        <ng-template appPickerHeader><app-menu-heading [label]="heading" /></ng-template>
      }
      <ng-template [appPickerLeading]="choices()" let-option>
        <openclaw-agent-avatar
          [appShownAgent]="option.agent?.id"
          [option]="option"
          [identity]="option.agent && identities()[option.agent.id]"
        />
      </ng-template>
    </openclaw-select-picker>
  `,
  styleUrl: "./styles/agent-select.css",
  encapsulation: ViewEncapsulation.None,
  providers: [ShownAgents],
  host: { class: "agent-select", "[class.agent-select--compact]": 'variant() === "compact"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentSelect {
  readonly options = input.required<readonly AgentSelectOption[]>();
  readonly value = input<string, string | null | undefined>("", { transform: (id) => id ?? "" });
  /** The name of the field. */
  readonly label = input("");
  /** A title above the list, for a list that is too short for a search field. */
  readonly menuLabel = input("");
  /** Shown while nothing is chosen. By default "No agents". */
  readonly placeholder = input("");
  /** What `agentIdentity` knows about the agents, by their id. */
  readonly identities = input<Readonly<Record<string, AgentIdentityResult>>>({});
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The agents are on their way: the list opens and shows them as soon as they are here. */
  readonly loading = input(false, { transform: booleanAttribute });
  readonly variant = input<"default" | "compact">("default");
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();
  readonly triggerId = input<string>();

  readonly valueChange = output<string>();
  readonly opened = output();
  readonly closed = output();
  /** The agents on screen whenever they change, to load their identities. */
  readonly shownAgents = output<readonly string[]>();

  private readonly picker = viewChild.required(SelectPicker);
  readonly isOpen = computed(() => this.picker().isOpen());

  protected readonly choices = computed(() => {
    const options = this.options();
    const value = this.value();
    const choices = options.map((option) => ({ ...option, badgeText: option.badge }));
    return value === "" || options.some((option) => option.value === value)
      ? choices
      : [...choices, { value, label: value, agent: { id: value }, badgeText: undefined }];
  });
  protected readonly current = computed(() => {
    const option = this.choices().find((choice) => choice.value === this.value());
    return { option, label: option?.label ?? (this.placeholder() || t("agents.noAgents")) };
  });
  protected readonly isDisabled = computed(
    () => this.disabled() || (this.options().length === 0 && !this.loading()),
  );
  protected readonly triggerLabel = computed(() => {
    const { option, label } = this.current();
    const text = [label, option?.badge].filter(Boolean).join(", ");
    return this.label() ? `${this.label()}: ${text}` : text;
  });

  constructor() {
    const { ids } = inject(ShownAgents);
    let active = true;
    let queued = false;
    let last: readonly string[] = [];
    inject(DestroyRef).onDestroy(() => (active = false));
    effect(() => {
      ids();
      if (queued) {
        return;
      }
      // An opening list adds many at once.
      queued = true;
      queueMicrotask(() => {
        queued = false;
        const next = [...new Set(untracked(ids))];
        if (active && (next.length !== last.length || next.some((id) => !last.includes(id)))) {
          last = next;
          this.shownAgents.emit(next);
        }
      });
    });
  }

  get trigger(): HTMLButtonElement {
    return this.picker().trigger;
  }

  focus(options?: FocusOptions): void {
    this.picker().focus(options);
  }

  open(): void {
    this.picker().open();
  }

  close(): boolean {
    return this.picker().close();
  }

  protected choose(value: string): void {
    const option = this.options().find((candidate) => candidate.value === value);
    if (option && !option.disabled && !this.isDisabled() && value !== this.value()) {
      this.valueChange.emit(value);
    }
  }
}
