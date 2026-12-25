import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { createResizeObserver } from "../../core/adapters/observers";
import {
  fitMentions,
  resolveSelectedMentions,
  sameSelectedMentions,
} from "../../chat/composer-menus/menus/selected-mentions";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { ViewerAvatar } from "../../shared/identity/viewer-avatar";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";

/**
 * Who gets a notification for the text, in one line with "+N" for those who do not fit.
 * Port of SelectedHumanMentions in ui/src/pages/chat/components/chat-composer-selected-mentions.tsx.
 */
@Component({
  selector: "app-palette-mentions",
  imports: [IconButton, IconDirective, TranslatePipe, ViewerAvatar],
  template: `
    @if (people().length > 0) {
      <div class="strip" role="status">
        <span class="label" [title]="'chat.mentions.invite' | t">
          <svg [appIcon]="bell"></svg>
          <span>{{ "chat.mentions.selectedLabel" | t }}</span>
        </span>
        <span class="sr-only">{{ "chat.mentions.invite" | t }} {{ names() }}</span>
        <span #line class="people" aria-hidden="true">
          @for (person of people(); track person.profileId; let last = $last) {
            <span
              #name
              class="composer-context-strip__person"
              [title]="person.label"
              [hidden]="$index >= visible()"
              [style.max-width.px]="$first ? firstMaxWidth() : null"
            >
              <openclaw-viewer-avatar [user]="person.user" decorative />
              <bdi>{{ person.name }}{{ last ? "" : "," }}</bdi>
            </span>
          }
          <span
            #more
            class="more"
            dir="ltr"
            [hidden]="visible() >= people().length"
            [title]="hiddenNames()"
            >+{{ people().length - visible() }}</span
          >
        </span>
        <button
          appIconButton
          class="remove"
          [size]="28"
          [icon]="close"
          [label]="'chat.mentions.remove' | t"
          [tooltip]="false"
          (click)="remove.emit()"
        ></button>
      </div>
    }
  `,
  styleUrl: "./styles/palette-mentions.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteMentions {
  readonly text = input.required<string>();
  readonly mentions = input.required<readonly HumanMention[]>();
  readonly avatarUrls = input.required<ReadonlyMap<string, string>>();
  readonly remove = output();

  protected readonly bell = iconFor("bell");
  protected readonly close = iconFor("x");
  private readonly line = viewChild<ElementRef<HTMLElement>>("line");
  private readonly more = viewChild<ElementRef<HTMLElement>>("more");
  private readonly persons = viewChildren<ElementRef<HTMLElement>>("name");
  private readonly fit = signal<{ visible: number; firstMaxWidth: number } | null>(null);
  private readonly fonts = signal(0);

  private readonly selected = computed(
    () => resolveSelectedMentions(this.text(), this.mentions(), this.avatarUrls()),
    { equal: sameSelectedMentions },
  );
  protected readonly people = computed(() =>
    this.selected().map((person) => ({
      ...person,
      user: {
        id: person.profileId,
        name: person.name,
        avatarUrl: person.avatarUrl,
        identity: { type: "profile" as const, id: person.profileId },
        watchedSessions: [],
      },
    })),
  );
  protected readonly names = computed(() =>
    this.people()
      .map((person) => person.name)
      .join(", "),
  );
  protected readonly visible = computed(() => this.fit()?.visible ?? this.people().length);
  protected readonly firstMaxWidth = computed(() => this.fit()?.firstMaxWidth ?? null);
  protected readonly hiddenNames = computed(() =>
    this.people()
      .slice(this.visible())
      .map((person) => person.label)
      .join(", "),
  );

  constructor() {
    afterRenderEffect({
      mixedReadWrite: () => {
        this.people();
        this.fonts();
        untracked(() => this.measure());
      },
    });
    createResizeObserver(
      () => {
        const line = this.line()?.nativeElement;
        return line ? [line] : [];
      },
      () => untracked(() => this.measure()),
    );
    inject(DestroyRef).onDestroy(
      observeFontLoading(document.fonts, () => this.fonts.update((count) => count + 1)),
    );
  }

  /** Measures every name in full, which only the DOM can do, and puts back what is shown. */
  private measure(): void {
    const line = this.line()?.nativeElement;
    const more = this.more()?.nativeElement;
    const persons = this.persons().map((person) => person.nativeElement);
    if (!line?.isConnected || !more || persons.length === 0) {
      return;
    }
    const all = [...persons, more];
    const before = all.map((element) => ({
      element,
      hidden: element.hidden,
      maxWidth: element.style.maxWidth,
    }));
    for (const element of all) {
      element.hidden = false;
      element.style.maxWidth = "";
    }
    const gap = Number.parseFloat(getComputedStyle(line).columnGap) || 0;
    const next = fitMentions(
      persons.map((person) => person.getBoundingClientRect().width),
      {
        available: line.clientWidth,
        gap,
        moreWidth: Math.max(more.getBoundingClientRect().width, more.scrollWidth),
      },
    );
    for (const { element, hidden, maxWidth } of before) {
      element.hidden = hidden;
      element.style.maxWidth = maxWidth;
    }
    const shown = this.fit();
    if (shown?.visible !== next.visible || shown.firstMaxWidth !== next.firstMaxWidth) {
      this.fit.set(next);
    }
  }
}
