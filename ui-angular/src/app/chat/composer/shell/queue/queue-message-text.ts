import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { SLASH_COMMANDS } from "@ui/lib/chat/commands.ts";
import {
  readComposerSkillReferences,
  subscribeSlashCommands,
  type ComposerSkillReference,
} from "@ui/lib/chat/skill-references.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { createResizeObserver } from "../../../../core/adapters/observers";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { PersonReferenceLabel } from "../../../../shared/identity/person-reference-label";
import { iconFor } from "../../../../shared/ui/icons";

const skillCatalog = projectSource(SLASH_COMMANDS, {
  read: (commands) => commands,
  subscribe: (_commands, notify) => subscribeSlashCommands(notify),
  equality: "revision",
});

type Part = {
  readonly text: string;
  readonly profileId?: string;
  readonly skill?: boolean;
};

function readParts(
  raw: string,
  text: string,
  mentions: readonly HumanMention[] | undefined,
): readonly Part[] {
  if (raw.includes("$")) {
    skillCatalog.revision();
  }
  const ranges: (HumanMention | ComposerSkillReference)[] = [
    ...(mentions ?? []),
    ...readComposerSkillReferences(raw),
  ].toSorted((left, right) => left.start - right.start);
  if (ranges.length === 0) {
    return [{ text }];
  }
  const parts: Part[] = [];
  let cursor = raw.length - raw.trimStart().length;
  for (const range of ranges) {
    if (range.start < cursor) {
      continue;
    }
    parts.push(
      { text: raw.slice(cursor, range.start) },
      "profileId" in range
        ? { text: raw.slice(range.start, range.end), profileId: range.profileId }
        : { text: range.label, skill: true },
    );
    cursor = range.end;
  }
  parts.push({ text: raw.slice(cursor).trimEnd() });
  return parts;
}

/** The text of a queued message, with the people and skills in it. */
@Component({
  selector: "app-queue-message-text",
  imports: [IconDirective, PersonReferenceLabel],
  // Each part has an element: a space around bare text would be drawn.
  template: `
    @for (part of parts(); track $index) {
      @if (part.profileId; as profileId) {
        <span class="markdown-person-reference chat-queue__mention"
          ><openclaw-person-reference-label [profileId]="profileId" [label]="part.text"
        /></span>
      } @else if (part.skill) {
        <span class="chat-composer-skill"><svg [appIcon]="sparkles"></svg>{{ part.text }}</span>
      } @else {
        <span>{{ part.text }}</span>
      }
    }
  `,
  styleUrl: "./styles/queue-text.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-queue__text",
    "[attr.title]": "text()",
    "[attr.data-text-overflow]": "clipped() ? 'inline' : 'none'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueueMessageText {
  readonly raw = input.required<string>();
  /** What is shown and said in full: `raw` without spaces around it, or the names of the files. */
  readonly text = input.required<string>();
  readonly mentions = input<readonly HumanMention[]>();

  protected readonly sparkles = iconFor("sparkles");
  protected readonly parts = computed(() => readParts(this.raw(), this.text(), this.mentions()));
  /** One line is too long on a phone, where it fades out at its end. */
  protected readonly clipped = signal(false);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const measure = () => this.clipped.set(element.scrollWidth > element.clientWidth + 1);
    afterRenderEffect({
      earlyRead: () => {
        this.parts();
        measure();
      },
    });
    createResizeObserver(() => [element], measure);
  }
}
