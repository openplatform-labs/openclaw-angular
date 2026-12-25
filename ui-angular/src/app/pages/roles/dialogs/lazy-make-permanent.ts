import { type LazyComponent, lazyComponent } from "../../../shared/content-views/lazy-component";

/**
 * The value of ROLE_MAKE_PERMANENT_DIALOG:
 *
 *     { provide: ROLE_MAKE_PERMANENT_DIALOG, useFactory: lazyRoleMakePermanentDialog }
 */
export function lazyRoleMakePermanentDialog(): LazyComponent<unknown> {
  return lazyComponent<unknown>(() =>
    import("./role-make-permanent-modal").then((module) => module.RoleMakePermanentModal),
  );
}
