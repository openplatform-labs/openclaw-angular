import { DestroyRef, inject, InjectionToken, type Signal, signal } from "@angular/core";
import { type AccessHost, createAccessHost } from "@ui/pages/access/access-host.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";

/** What the page needs of the application. */
export const ACCESS_HOST = new InjectionToken<AccessHost>("ACCESS_HOST");

/** For the page. Everything that it started ends with it. */
export function accessHost(): AccessHost {
  const lifetime = new AbortController();
  inject(DestroyRef).onDestroy(() => lifetime.abort());
  return createAccessHost(inject(APPLICATION_CONTEXT), lifetime.signal);
}

type Connection = AccessHost["connection"];
const sameConnection = (a: Connection, b: Connection) =>
  a.connected === b.connected &&
  a.canAdmin === b.canAdmin &&
  a.revision === b.revision &&
  a.client === b.client;

/** `connection` of the host, for templates. */
export function accessConnection(host: AccessHost): Signal<Connection> {
  const connection = signal(host.connection, { equal: sameConnection });
  inject(DestroyRef).onDestroy(host.subscribe(() => connection.set(host.connection)));
  return connection.asReadonly();
}
