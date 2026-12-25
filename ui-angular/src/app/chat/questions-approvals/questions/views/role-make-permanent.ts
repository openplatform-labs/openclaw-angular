import { InjectionToken } from "@angular/core";
import type { LazyComponent } from "../../../../shared/content-views/lazy-component";

/**
 * The dialog that adds the tools of a person to a role, `RoleMakePermanentModal` of
 * ui/src/pages/roles. The roles page provides it, with the inputs `person`, `tools`, `clear` and
 * `closeDialog`. Without it the list of tools says that the dialog could not be loaded.
 */
export const ROLE_MAKE_PERMANENT_DIALOG = new InjectionToken<LazyComponent<unknown> | null>(
  "dialog for a permanent role",
  { providedIn: "root", factory: () => null },
);
