import type { ChatMediaPlaybackMode } from "@ui/pages/chat/components/chat-media-playback.ts";

/** The address and the access of a file, as the media stores publish them, often a moment later. */
export const textOrEmpty = (value: string | null | undefined): string => value ?? "";
export const playbackOrNative = (value: ChatMediaPlaybackMode | undefined): ChatMediaPlaybackMode =>
  value ?? "native";
export const tokenOrNull = (value: string | null | undefined): string | null => value ?? null;
