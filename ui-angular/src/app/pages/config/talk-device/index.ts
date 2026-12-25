/**
 * The device part of the talk page (`talk-device.tsx`, `talk-device-controls.tsx`, the wake words of
 * `talk-page.tsx` and the chimes of `talk.tsx`). Both sections are children of `app-settings-page`
 * and need nothing from the page but the shared context.
 *
 * `<app-talk-device-section />` stands where the original has `DeviceTalk` and `VoiceWakeEditor`:
 * after the settings of the agents, before the voice settings. It draws the section of the native
 * app, when the page runs in one, and the wake words with their read, save, retry and draft. Show it
 * also while the configuration may not be read (`settingsDisclosed === false`).
 *
 * `<app-talk-chimes-section [splitMode]="mode() === 'stt-tts'" />` stands where the original has
 * "Chimes": the last section of the page, before "Advanced".
 */
export { TalkChimesSection } from "./talk-chimes-section";
export { TalkDeviceSection } from "./talk-device-section";
