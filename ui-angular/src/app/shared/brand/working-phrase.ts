import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";
import { I18nService } from "../../core/i18n/i18n.service";

registerEnglishCatalog(registerChatComposerEnglish);

const PHRASE_KEYS = [
  "shelling",
  "scuttling",
  "clawing",
  "pinching",
  "molting",
  "bubbling",
  "tiding",
  "reefing",
  "cracking",
  "sifting",
  "brining",
  "nautiling",
  "krilling",
  "barnacling",
  "lobstering",
  "tidepooling",
  "pearling",
  "snapping",
  "surfacing",
] as const;

const SHOW_AFTER_MS = 30_000;
const ROTATE_EVERY_MS = 45_000;

const greatestCommonDivisor = (left: number, right: number): number =>
  right === 0 ? left : greatestCommonDivisor(right, left % right);

/** Which phrase a turn of the rotation shows: every one comes up once before the first returns. */
function phraseIndex(seed: string, turn: number, length: number): number {
  const offset = fnv1aUtf16(`${seed}:offset`) % length;
  let stride = length === 1 ? 0 : 1 + (fnv1aUtf16(`${seed}:stride`) % (length - 1));
  while (greatestCommonDivisor(stride, length) !== 1) {
    stride = (stride % (length - 1)) + 1;
  }
  return (offset + turn * stride) % length;
}

/** "· Scuttling" beside the time of a run that goes on for longer than half a minute. */
@Component({
  selector: "openclaw-working-phrase",
  template: `
    @let text = phrase();
    @if (text !== undefined) {
      <span>·</span> {{ text }}
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkingPhrase {
  /** When the run started; nothing is shown without it. */
  readonly startMs = input<number | null>(null);
  /** The same seed gives the same order. */
  readonly seed = input("");
  /** Phrases of the theme. Without them the translated ones are used, with none nothing is shown. */
  readonly phrases = input<readonly string[] | undefined>();

  private readonly i18n = inject(I18nService);
  private readonly now = createVisibleTime(1_000, {
    active: () => this.startMs() !== null && this.phrases()?.length !== 0,
  });

  protected readonly phrase = computed(() => {
    const start = this.startMs();
    const phrases = this.phrases();
    if (start === null || phrases?.length === 0) {
      return undefined;
    }
    const shownFor = this.now() - start - SHOW_AFTER_MS;
    if (shownFor < 0) {
      return undefined;
    }
    const turn = Math.floor(shownFor / ROTATE_EVERY_MS);
    const index = phraseIndex(this.seed(), turn, phrases?.length ?? PHRASE_KEYS.length);
    return phrases ? phrases[index] : this.i18n.t(`chat.progressLabels.${PHRASE_KEYS[index]}`);
  });
}
