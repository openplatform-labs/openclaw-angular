import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerChatSessionSharingEnglish);

/** A piece of a sentence; the name of a person is isolated from the text around it. */
export type TypingSentencePart = { text: string; name?: true };
export type TypingSentence = { text: string; parts: readonly TypingSentencePart[] };

const MARKER = "\u0001";
let listFormatter: Intl.ListFormat | undefined;
let listLocale: string | undefined;

/** "Ana, Ben and 3 others are typing", as text and in pieces. */
export function typingSentence(names: readonly string[]): TypingSentence {
  const locale = getLocale();
  if (!listFormatter || listLocale !== locale) {
    listLocale = locale;
    listFormatter = new Intl.ListFormat(locale, { type: "conjunction", style: "long" });
  }
  const visibleNames = names.length > 3 ? names.slice(0, 2) : names;
  const items = [...visibleNames];
  if (names.length > 3) {
    items.push(t("chat.sessionSuggestions.typingOthers", { count: String(names.length - 2) }));
  }
  let nameIndex = 0;
  const nameParts = listFormatter
    .formatToParts(items)
    .map((part): TypingSentencePart =>
      part.type === "element" && nameIndex++ < visibleNames.length
        ? { text: part.value, name: true }
        : { text: part.value },
    );
  const key =
    names.length === 1 ? "chat.sessionSuggestions.typing" : "chat.sessionSuggestions.typingMany";
  const list = listFormatter.format(items);
  return {
    text: t(key, { name: list, names: list }),
    parts: t(key, { name: MARKER, names: MARKER })
      .split(MARKER)
      .flatMap((text, index) => (index ? [...nameParts, { text }] : [{ text }]))
      .filter((part) => part.text),
  };
}
