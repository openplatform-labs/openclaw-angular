import { InjectionToken } from "@angular/core";
import type { TemplatesCatalog } from "../templates-catalog";

/** The catalog around a view. The page and the dialog of a template provide their own. */
export const TEMPLATES_CATALOG = new InjectionToken<TemplatesCatalog>("TEMPLATES_CATALOG");
