import type { Signal } from "@angular/core";
import type {
  McpAppDiscoveredServer,
  McpAppExtensionTarget,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { ChatAttachmentInputHandle } from "@ui/pages/chat/components/chat-attachment-inputs.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import type { PluginActionItem } from "@ui/plugins/control-ui-actions.ts";
import type { IconName } from "../../../../shared/ui/icons";

/** The apps of the session whose resources can be attached. Read inside a `computed`. */
export interface PlusMenuResourceCatalog {
  available(): boolean;
  servers(): readonly McpAppDiscoveredServer[];
  target(): McpAppExtensionTarget;
  /** Runs a discovery that waited for the user. */
  refreshDeferred?(): void;
}

/** A switch that the page adds to the root of the menu. */
export type PlusMenuRootToggle = {
  readonly value: string;
  readonly label: string;
  readonly icon?: IconName;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly title?: string;
  readonly onChange: (checked: boolean) => void;
};

/** Port of ChatComposerPlusMenuProps in ui/src, as signals. */
export interface PlusMenuOptions {
  readonly attachments: Signal<ChatAttachmentControlsProps>;
  /** Opens the file fields and the camera. */
  readonly inputHandle: Pick<ChatAttachmentInputHandle, "open">;
  /** Null for a session without skills and connectors. */
  readonly capabilities: Signal<ChatComposerCapabilityMenuProps | null | undefined>;
  readonly toolOverrides: Signal<SessionToolOverrides | null | undefined>;
  readonly disabled: Signal<boolean>;
  readonly resources?: Signal<PlusMenuResourceCatalog | undefined>;
  /** What plugins add on a phone, where they have no room in the toolbar. */
  readonly pluginActions?: Signal<readonly PluginActionItem[] | undefined>;
  /** On a phone the microphone is chosen in this menu. */
  readonly microphone?: Signal<MicrophonePickerProps | undefined>;
  readonly rootToggles?: Signal<readonly PlusMenuRootToggle[] | undefined>;
  /**
   * Closes the panel at once, without a transition, before the browser opens a file dialog.
   * Return false if it stayed open. By default the panel only follows `open`.
   */
  readonly closePanel?: () => boolean;
}

/** One state of the menu, for the functions that make its rows. */
export type PlusMenuInput = {
  readonly capabilities: ChatComposerCapabilityMenuProps | null;
  readonly toolOverrides: SessionToolOverrides | null | undefined;
};

export type CapabilityInput = PlusMenuInput & {
  readonly capabilities: ChatComposerCapabilityMenuProps;
};
