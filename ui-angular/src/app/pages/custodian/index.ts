/**
 * The conversation with the custodian. The assistant panel shows `CustodianSurface` with `compact`;
 * load it lazily.
 */
export * from "./surface";
export { CustodianAlertCard } from "./views/custodian-alert-card";
export { CustodianChangeHistory, type HistorySnapshot } from "./views/custodian-history";
export { CustodianChannelOnboardingNudge, CustodianEventNudgeView } from "./views/custodian-nudge";
export { CustodianSetupCard } from "./views/custodian-setup-card";
export { CustodianSurface } from "./views/custodian-surface";
