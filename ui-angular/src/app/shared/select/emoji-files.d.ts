/** Every emoji by its name, as in ":rocket:". */
declare module "markdown-it-emoji/lib/data/full.mjs" {
  const definitions: Readonly<Record<string, string>>;
  export default definitions;
}
