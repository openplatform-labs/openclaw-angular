import type { IconData } from "@ui/components/icon-data-types.ts";
import type { DraftCloudProfile, DraftEnvironment } from "@ui/pages/new-session/discovery.ts";

/** A row of a picker, and what the card beside it says. */
export type SessionMenuItemData = {
  readonly value: string;
  readonly label: string;
  /** Another icon goes into the content, marked with `appMenuItemIcon`. */
  readonly icon?: IconData;
  readonly accessibleProvider?: string;
  readonly description?: string;
  readonly sub?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly title?: string;
  /** A click leaves the picker open. */
  readonly keepOpen?: boolean;
  /** One line, with a card for the details. */
  readonly compact?: boolean;
  readonly capacityLabel?: string;
  readonly platform?: string;
  readonly summary?: string;
  readonly selectedSummary?: string;
  readonly hasSubmenu?: boolean;
  readonly suggested?: boolean;
  readonly capabilityLabels?: readonly string[];
  readonly hardware?: string;
  readonly hideDetails?: boolean;
  readonly remediation?: "enable-session-hosting" | "update-device";
  readonly updateStatus?: DraftEnvironment["updateStatus"];
  /** Absent when the Gateway does not offer an update for this device. */
  readonly onUpdate?: () => Promise<void>;
  readonly provider?: string;
  readonly trust?: DraftCloudProfile["trust"];
  readonly onSelect: () => void;
};
