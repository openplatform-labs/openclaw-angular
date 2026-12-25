/** Replaces ui/src/components/tooltip.ts, so that ui/src reaches the tooltips of shared/floating. */
export { consumeTooltipEscape } from "@ui/components/tooltip-owner.ts";
export { focusWithoutTooltip } from "../../../shared/floating/tooltip-surface";
