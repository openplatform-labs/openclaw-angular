import type { QuestionPanelQuestion } from "@ui/pages/chat/components/chat-question-types.ts";

const STEPS: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

export interface QuestionKeyActions {
  /** The options on screen, in order. */
  readonly values: readonly string[];
  readonly role: "button" | "checkbox" | "radio" | undefined;
  readonly answered: boolean;
  /** The user has answered in this panel or gone to another question. */
  readonly touched: boolean;
  readonly advance: () => void;
  /** `stay` keeps the question on screen, as the arrow keys do. */
  readonly choose: (value: string, stay: boolean) => void;
  readonly focusAnswer: () => void;
}

function radioIndex(event: KeyboardEvent, option: HTMLElement, count: number): number | undefined {
  if (event.key === "Home") {
    return 0;
  }
  if (event.key === "End") {
    return count - 1;
  }
  const step = STEPS[event.key];
  if (step === undefined) {
    return undefined;
  }
  const mirrored =
    (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
    getComputedStyle(option).direction === "rtl";
  return (Number(option.dataset["optionIndex"]) + (mirrored ? -step : step) + count) % count;
}

/**
 * The keys of the question panel. The options carry `data-option-index`, on the element that has
 * the focus or on an element around it. Port of `handleKeyDown` in
 * ui/src/pages/chat/components/chat-question-panel.tsx.
 */
export function handleQuestionKey(
  event: KeyboardEvent,
  question: QuestionPanelQuestion,
  actions: QuestionKeyActions,
): void {
  if (event.isComposing || event.keyCode === 229) {
    return;
  }
  const panel = event.currentTarget;
  // The components of Carbon keep their native controls in a shadow root.
  const path = event.composedPath();
  const inside = panel ? path.slice(0, path.indexOf(panel)) : path;
  const target = path[0];
  const option = inside.find(
    (node): node is HTMLElement =>
      node instanceof HTMLElement && node.dataset["optionIndex"] !== undefined,
  );
  if (
    inside.some(
      (node) => node instanceof Element && node.classList.contains("chat-question-message"),
    ) ||
    target instanceof HTMLAnchorElement ||
    (target instanceof HTMLInputElement && target.type === "file")
  ) {
    return;
  }
  const { key } = event;
  const text = target instanceof HTMLTextAreaElement;
  const field = target instanceof HTMLInputElement && !option;
  if (
    key === "Enter" &&
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    (target === panel || text || field || (option && actions.role !== "button")) &&
    actions.answered
  ) {
    event.preventDefault();
    actions.advance();
    return;
  }
  if (text || event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }
  if (key === "Enter" && !(target instanceof HTMLButtonElement) && !option) {
    // The panel takes the focus by itself: until it was used, Enter was meant for the draft.
    if (actions.answered && (target !== panel || actions.touched)) {
      event.preventDefault();
      actions.advance();
    }
    return;
  }
  if (field) {
    return;
  }
  const { values } = actions;
  if (option && actions.role === "radio") {
    const next = radioIndex(event, option, values.length);
    const value = next === undefined ? undefined : values[next];
    if (value !== undefined && panel instanceof HTMLElement) {
      event.preventDefault();
      actions.choose(value, true);
      panel.querySelector<HTMLElement>(`[data-option-index="${next}"]`)?.focus();
      return;
    }
  }
  const index = /^[1-9]$/u.test(key) ? Number(key) - 1 : -1;
  const value = values[index];
  if (value !== undefined) {
    event.preventDefault();
    actions.choose(value, false);
    return;
  }
  const { options } = question;
  if (
    index >= 0 &&
    options.length > 0 &&
    options.length < 9 &&
    !question.resource &&
    question.isOther &&
    index === options.length
  ) {
    event.preventDefault();
    actions.focusAnswer();
  }
}
