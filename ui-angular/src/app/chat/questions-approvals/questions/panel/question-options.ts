import { registerChatQuestionPanelEnglish } from "@ui/i18n/locales/en-chat-question-panel.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { QuestionPanelQuestion } from "@ui/pages/chat/components/chat-question-types.ts";

registerEnglishCatalog(registerChatQuestionPanelEnglish);

/** The number keys 1 to 9 choose an answer. */
const SHORTCUTS = 9;

export interface QuestionOptionRow {
  /** What is sent. The label, unless the question gives another value. */
  readonly value: string;
  readonly label: string;
  readonly description: string | undefined;
  /** For `data-option-index`, by which the arrow keys find the next one. */
  readonly index: number;
  readonly selected: boolean;
  /** For `aria-checked`. Undefined for a chosen resource, which can only be removed. */
  readonly checked: "true" | "false" | undefined;
  readonly tabIndex: 0 | -1;
  /** For `data-shortcut` and the key that is shown. */
  readonly shortcut: number | undefined;
  /** For `aria-label` of a chosen resource: "Remove …". */
  readonly removeLabel: string | undefined;
  /** A picture that came with the question. */
  readonly image: string | undefined;
  /** A picture elsewhere is never loaded by itself. The link stands behind the option. */
  readonly externalImage: { readonly url: string; readonly label: string } | undefined;
}

export interface QuestionOptionsView {
  readonly role: "group" | "radiogroup";
  readonly optionRole: "button" | "checkbox" | "radio";
  readonly label: string;
  readonly rows: readonly QuestionOptionRow[];
  /** Every row leaves room for a picture. */
  readonly thumbnails: boolean;
}

/** The answers to choose from. Null without any. Port of `QuestionOptions` in ui/src. */
export function resolveQuestionOptions(
  question: QuestionPanelQuestion,
  selected: ReadonlySet<string>,
): QuestionOptionsView | null {
  if (question.options.length === 0) {
    return null;
  }
  const implicit = question.resource?.selection === "implicit";
  const { multiSelect } = question;
  const visible = question.options.filter(
    (option) => !implicit || selected.has(option.value ?? option.label),
  );
  return {
    role: multiSelect ? "group" : "radiogroup",
    optionRole: implicit ? "button" : multiSelect ? "checkbox" : "radio",
    label: question.header,
    thumbnails: visible.some((option) => option.thumbnail),
    rows: visible.map((option, index): QuestionOptionRow => {
      const value = option.value ?? option.label;
      const isSelected = selected.has(value);
      const { thumbnail } = option;
      const embedded = thumbnail?.startsWith("data:");
      return {
        value,
        label: option.label,
        description: option.description,
        index,
        selected: isSelected,
        checked: implicit ? undefined : isSelected ? "true" : "false",
        tabIndex: multiSelect || isSelected || (selected.size === 0 && index === 0) ? 0 : -1,
        shortcut: index < SHORTCUTS ? index + 1 : undefined,
        removeLabel: implicit ? t("common.multiSelect.remove", { value: option.label }) : undefined,
        image: embedded ? thumbnail : undefined,
        externalImage:
          thumbnail && !embedded
            ? {
                url: thumbnail,
                label: `${t("chat.externalImage.notLoaded")}: ${option.label} — ${t("chat.externalImage.open")}`,
              }
            : undefined,
      };
    }),
  };
}

export interface QuestionFreeTextView {
  /** `field` stands alone; `other` is the last of the options. */
  readonly kind: "field" | "other";
  /** The text of the label, or `aria-label` for `other`. */
  readonly label: string;
  readonly placeholder: string;
  /** For `aria-description` of a field with several lines. Undefined for a secret. */
  readonly hint: string | undefined;
  /** There is an answer in the field. */
  readonly selected: boolean;
  readonly marker: "checkbox" | "radio" | undefined;
  /** The key that is shown. */
  readonly key: number | undefined;
  /** For `data-shortcut`. Undefined while the panel is locked. */
  readonly shortcut: number | undefined;
  /** A password field. Undefined for other answers. */
  readonly secret:
    | {
        readonly type: "password" | "text";
        readonly revealed: boolean;
        readonly toggleLabel: string;
      }
    | undefined;
}

/** The answer in own words. Null when the question does not take one. */
export function resolveQuestionFreeText(
  question: QuestionPanelQuestion,
  state: { hasAnswer: boolean; disabled: boolean; revealed: boolean },
): QuestionFreeTextView | null {
  const { options } = question;
  if (question.resource || (options.length > 0 && !question.isOther)) {
    return null;
  }
  const alone = options.length === 0;
  const answerLabel = question.header || t("chat.questions.answer");
  const key = !alone && options.length < SHORTCUTS ? options.length + 1 : undefined;
  return {
    kind: alone ? "field" : "other",
    label: alone ? answerLabel : t("chat.questions.ownAnswerFor", { header: question.header }),
    placeholder: alone
      ? t("chat.questions.answerPlaceholder", {
          label: question.secretStore?.name ?? answerLabel,
        })
      : t("chat.questions.other"),
    hint: question.isSecret
      ? undefined
      : t("chat.questions.multilineHint", { shortcut: "Ctrl/⌘+Enter" }),
    selected: state.hasAnswer,
    marker: alone ? undefined : question.multiSelect ? "checkbox" : "radio",
    key,
    shortcut: state.disabled ? undefined : key,
    secret: question.isSecret
      ? {
          type: state.revealed ? "text" : "password",
          revealed: state.revealed,
          toggleLabel: t(
            state.revealed ? "chat.questions.hideSecret" : "chat.questions.showSecret",
          ),
        }
      : undefined,
  };
}
