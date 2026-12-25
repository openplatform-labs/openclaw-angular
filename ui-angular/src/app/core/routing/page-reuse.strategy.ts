import { Injectable } from "@angular/core";
import { BaseRouteReuseStrategy, type ActivatedRouteSnapshot } from "@angular/router";

/** Keeps one page instance across routes with the same `data.reuseKey`. */
@Injectable()
export class PageReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(
    future: ActivatedRouteSnapshot,
    current: ActivatedRouteSnapshot,
  ): boolean {
    const key: unknown = future.data["reuseKey"];
    return (
      super.shouldReuseRoute(future, current) ||
      (typeof key === "string" && key === current.data["reuseKey"])
    );
  }
}
