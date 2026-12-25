/**
 * Test support only. createContext() of ui/src/test-helpers/app-sidebar.ts makes a Solid router
 * and stops it. The tests of the tab icon do not use it.
 */
export * from "../app-routes";

export const createApplicationRouter = () => ({ stop: () => undefined });
