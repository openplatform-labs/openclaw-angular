export const QUICK_REACTIONS = ["👍", "❤️", "🎉", "👀", "🚀", "😂"] as const;

/** Shown in the search panel while nothing is searched. */
export const REACTION_SEARCH_DEFAULTS: readonly string[] = [
  ...QUICK_REACTIONS,
  "👎",
  "🙏",
  "🔥",
  "✅",
  "❌",
  "💯",
  "🤔",
  "😮",
  "😢",
  "👏",
  "🙌",
  "💡",
  "🐛",
  "🦞",
  "⚠️",
  "🤝",
  "✨",
  "🎯",
];
