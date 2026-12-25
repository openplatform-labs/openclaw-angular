import type { Signal } from "@angular/core";
import type { AgentToolAccess } from "../state/tool-access";

/** What the parts of the panel share. */
export type AgentToolAccessView = AgentToolAccess & {
  /** A change is being stored. The controls refuse another one, but keep their look and the focus. */
  readonly saving: Signal<boolean>;
};
