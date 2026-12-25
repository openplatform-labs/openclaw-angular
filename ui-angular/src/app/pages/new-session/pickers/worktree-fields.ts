import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { isWorktreeNameValid } from "@ui/pages/new-session/create-params.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Popover, PopoverBody } from "../../../shared/floating/popover";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { MiddleTruncated, splitEnd } from "../../../shared/ui/middle-truncated";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const MAX_SUGGESTIONS = 8;
let instances = 0;

/** The branch that a worktree starts from, and its name. */
@Component({
  selector: "app-worktree-fields",
  imports: [InlineAlert, MiddleTruncated, Popover, PopoverBody, Tooltip, TranslatePipe],
  template: `
    <div class="new-session-page__checkout-fields">
      <div class="new-session-page__menu-field">
        <span>{{ "newSession.worktreeBaseRef" | t }}</span>
        <div class="new-session-page__branch-field" (focusout)="leaveBranch($event)">
          <input
            #baseRef
            id="new-session-worktree-base-ref"
            type="text"
            autocomplete="off"
            [attr.role]="hasBranches() ? 'combobox' : null"
            [attr.aria-label]="'newSession.worktreeBaseRef' | t"
            [attr.aria-autocomplete]="hasBranches() ? 'list' : null"
            [attr.aria-controls]="hasBranches() ? 'new-session-worktree-branch-suggestions' : null"
            [attr.aria-expanded]="hasBranches() ? suggestionsVisible() : null"
            [attr.aria-activedescendant]="activeId()"
            [disabled]="disabled()"
            [placeholder]="placeholder()"
            [value]="params().place.baseRef"
            (focus)="suggestionsOpen.set(true)"
            (input)="typeBranch(baseRef.value)"
            (keydown)="branchKey($event)"
          />
          @if (hasBranches()) {
            <app-popover
              #branchPopup
              panelId="new-session-worktree-branch-popup"
              panelClass="new-session-page__branch-popup"
              [label]="'newSession.worktreeBaseRef' | t"
              (openChange)="suggestionsOpen.set($event)"
            >
              <ng-template appPopoverBody>
                <div
                  id="new-session-worktree-branch-suggestions"
                  class="new-session-page__branch-suggestions"
                  role="listbox"
                  [attr.aria-label]="'newSession.worktreeBaseRef' | t"
                >
                  @for (branch of suggestions(); track branch.name) {
                    <button
                      type="button"
                      role="option"
                      tabindex="-1"
                      class="session-menu__item"
                      [id]="'new-session-worktree-branch-suggestion-' + $index"
                      [attr.aria-selected]="branch.name === activeBranch()"
                      [attr.data-worktree-suggestion]="branch.name"
                      (mousedown)="$event.preventDefault()"
                      (click)="chooseBranch(branch.name)"
                    >
                      <app-middle-truncated [head]="branch.split.head" [tail]="branch.split.tail" />
                    </button>
                  }
                </div>
              </ng-template>
            </app-popover>
          }
        </div>
      </div>
      @if (branchesUnavailable()) {
        <div class="new-session-page__menu-note" role="status">
          {{ "newSession.worktreeBranchesUnavailable" | t }}
        </div>
      }
      @if (!params().place.remoteRepository) {
        <div class="new-session-page__menu-field">
          <label [for]="ids.name">{{ "newSession.worktreeName" | t }}</label>
          <input
            #name
            type="text"
            data-worktree-name=""
            autocomplete="off"
            [id]="ids.name"
            [appTooltip]="branchNote()"
            [appTooltipOptions]="{ describe: false }"
            [disabled]="disabled()"
            [placeholder]="'newSession.worktreeNamePlaceholder' | t"
            [attr.aria-invalid]="nameInvalid() ? 'true' : null"
            [attr.aria-describedby]="
              nameInvalid() ? ids.error + ' ' + ids.note : branchNote() ? ids.note : null
            "
            [value]="params().place.worktreeName"
            (input)="params().place.setWorktreeName(name.value)"
            (keydown)="fieldKey($event)"
          />
        </div>
        <span hidden [id]="ids.note">{{ branchNote() }}</span>
        @if (nameInvalid()) {
          <app-inline-alert
            class="new-session-page__worktree-name-error"
            tone="danger"
            compact
            role="none"
            [id]="ids.error"
            >{{ "newSession.worktreeNameInvalid" | t }}</app-inline-alert
          >
        }
      }
    </div>
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorktreeFields {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  /** Escape in a field. */
  readonly closed = output();
  /** Enter in a field. */
  readonly confirmed = output();

  private readonly injector = inject(Injector);
  private readonly baseRef = viewChild.required<ElementRef<HTMLInputElement>>("baseRef");
  private readonly name = viewChild<ElementRef<HTMLInputElement>>("name");
  private readonly popup = viewChild<Popover>("branchPopup");
  protected readonly ids = createIds();

  protected readonly suggestionsOpen = signal(false);
  /** The branch that the arrow keys reached. */
  private readonly highlighted = signal<string | null>(null);

  protected readonly disabled = computed(() => {
    const { pendingPlacement, submitting } = this.params();
    return submitting || pendingPlacement;
  });
  private readonly repository = computed(() => {
    const { repository } = this.params().place;
    return repository.kind === "git" ? repository : null;
  });
  protected readonly hasBranches = computed(() => Boolean(this.repository()?.branches.length));
  protected readonly placeholder = computed(() =>
    this.params().place.repository.kind === "checking"
      ? t("common.loading")
      : (this.repository()?.defaultBranch ?? t("newSession.worktreeBaseRef")),
  );
  private readonly branches = computed(() => this.repository()?.branches);
  private readonly query = computed(() => this.params().place.baseRef.trim().toLowerCase());
  /** Branches that begin with the text come first. Read again only for other branches or text. */
  protected readonly suggestions = computed(() => {
    const all = this.branches() ?? [];
    const query = this.query();
    const leading: typeof all = [];
    const rest: typeof all = [];
    for (const branch of all) {
      const name = branch.name.toLowerCase();
      if (name.startsWith(query) || name.includes(`/${query}`)) {
        leading.push(branch);
        if (leading.length === MAX_SUGGESTIONS) {
          break;
        }
      } else if (rest.length < MAX_SUGGESTIONS && name.includes(query)) {
        rest.push(branch);
      }
    }
    return [...leading, ...rest]
      .slice(0, MAX_SUGGESTIONS)
      .map(({ name }) => ({ name, split: splitEnd(name) }));
  });
  protected readonly suggestionsVisible = computed(
    () => this.hasBranches() && this.suggestionsOpen() && this.suggestions().length > 0,
  );
  private readonly activeIndex = computed(() =>
    this.suggestions().findIndex((branch) => branch.name === this.highlighted()),
  );
  protected readonly activeBranch = computed(
    () => this.suggestions()[this.activeIndex()]?.name ?? null,
  );
  protected readonly activeId = computed(() =>
    this.activeIndex() < 0 ? null : suggestionId(this.activeIndex()),
  );

  protected readonly branchesUnavailable = computed(
    () => this.repository()?.branchesUnavailable === true,
  );
  protected readonly branchNote = computed(() => {
    const name = this.params().place.worktreeName.trim();
    return name ? t("newSession.worktreeBranchNote", { branch: `openclaw/${name}` }) : undefined;
  });
  protected readonly nameInvalid = computed(
    () => !this.disabled() && !isWorktreeNameValid(this.params().place.worktreeName),
  );

  constructor() {
    afterRenderEffect(() => {
      const popup = this.popup();
      const visible = this.suggestionsVisible();
      const field = this.baseRef().nativeElement;
      untracked(() => {
        if (popup && visible && !popup.isOpen()) {
          popup.openFrom(field);
        } else if (popup && !visible && popup.isOpen()) {
          popup.close("none");
        }
      });
    });
  }

  protected typeBranch(branch: string): void {
    this.highlighted.set(null);
    this.suggestionsOpen.set(true);
    this.params().place.setBaseRef(branch);
  }

  protected chooseBranch(branch: string): void {
    this.params().place.setBaseRef(branch);
    this.closeSuggestions();
  }

  protected leaveBranch(event: FocusEvent): void {
    const field = event.currentTarget;
    const next = event.relatedTarget;
    if (!(field instanceof Node && next instanceof Node && field.contains(next))) {
      this.closeSuggestions();
    }
  }

  protected branchKey(event: KeyboardEvent): void {
    if (!isComposingKeyboardEvent(event) && this.moveInSuggestions(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    this.fieldKey(event);
  }

  protected fieldKey(event: KeyboardEvent): void {
    if (isComposingKeyboardEvent(event)) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closed.emit();
      return;
    }
    const name = this.name()?.nativeElement.value ?? "";
    if (
      event.key === "Enter" &&
      (this.params().place.remoteRepository || isWorktreeNameValid(name))
    ) {
      event.preventDefault();
      this.confirmed.emit();
    }
  }

  /** True when the key belonged to the suggestions. */
  private moveInSuggestions(key: string): boolean {
    const branches = this.hasBranches() ? this.suggestions() : [];
    const active = this.activeIndex();
    const chosen = this.activeBranch();
    if (key === "Enter" && chosen !== null) {
      this.chooseBranch(chosen);
      return true;
    }
    if (branches.length === 0 || (key !== "ArrowDown" && key !== "ArrowUp")) {
      return false;
    }
    const step = key === "ArrowDown" ? 1 : -1;
    const next =
      active < 0
        ? step === 1
          ? 0
          : branches.length - 1
        : (active + step + branches.length) % branches.length;
    this.highlighted.set(branches[next]?.name ?? null);
    this.suggestionsOpen.set(true);
    afterNextRender(
      () =>
        this.baseRef()
          .nativeElement.ownerDocument.getElementById(suggestionId(next))
          ?.scrollIntoView({ block: "nearest" }),
      { injector: this.injector },
    );
    return true;
  }

  private closeSuggestions(): void {
    this.suggestionsOpen.set(false);
    this.highlighted.set(null);
  }
}

const suggestionId = (index: number) => `new-session-worktree-branch-suggestion-${index}`;

function createIds() {
  const id = `new-session-worktree-${(instances += 1)}`;
  return { name: `${id}-name`, error: `${id}-error`, note: `${id}-note` };
}
