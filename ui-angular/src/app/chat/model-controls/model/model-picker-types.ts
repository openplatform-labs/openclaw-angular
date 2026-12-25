import type { ModelAuthStatusResult } from "@ui/api/types.ts";
import type { ChatModelCatalogState } from "@ui/lib/model-catalog-store.ts";
import type { ChatModelAccountSection } from "@ui/pages/chat/components/chat-model-account-control.ts";
import type {
  ChatModelPickerOption,
  ChatModelPickerTargetGroup,
} from "@ui/pages/chat/components/chat-model-picker-options.ts";
import type { ContextWindowOptions } from "../context/context-window";

export type { ChatModelPickerOption, ChatModelPickerTargetGroup };

/** Port of ChatModelPickerParams in ui/src/pages/chat/components/chat-model-picker.tsx. */
export interface ModelPickerOptions {
  readonly modelAuthStatusResult?: ModelAuthStatusResult | null;
  readonly authProfileId?: string;
  readonly accountSection?: ChatModelAccountSection;
  readonly contextWindow?: ContextWindowOptions;
  readonly disabled: boolean;
  readonly disabledReason?: string;
  readonly modelCatalogState?: ChatModelCatalogState;
  /** The session cannot change its model. */
  readonly modelSelectionLocked: boolean;
  /** For how much the choice counts: this session, the agent, or everything. */
  readonly selectionScopeDescription?: string;
  readonly modelOptions: readonly ChatModelPickerOption[];
  /** Asks the picker to open, or to close. */
  readonly open?: boolean;
  /** Agents of other programs that can take the session. */
  readonly targetGroups?: readonly ChatModelPickerTargetGroup[];
  readonly selectedModelValue: string;
  readonly selectedAgentRuntime?: string;
  readonly sessionModelPinned: boolean;
  readonly sessionKey: string;
  readonly triggerModelLabel: string;
  readonly triggerBrandedLabel?: string;
  readonly triggerModelValue?: string;
  readonly triggerStatusLabel?: string;
  readonly onModelSetup?: (provider?: string) => void;
  readonly onProviderSettings?: (provider: string) => void;
  readonly onOpen?: () => unknown;
  readonly onOpenChange?: (open: boolean) => void;
  readonly onModelSelect: (
    value: string,
    sessionKey: string,
    agentRuntime?: string | null,
  ) => Promise<unknown>;
  readonly onTargetRetry?: (groupId: string) => unknown;
  readonly onTargetSelect?: (groupId: string, value: string) => unknown;
}
