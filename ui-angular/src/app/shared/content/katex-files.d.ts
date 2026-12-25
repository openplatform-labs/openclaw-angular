/** Files of the katex package that katex-assets.ts bundles with Angular's `loader` attribute. */
declare module "katex/dist/katex.min.css" {
  const styles: string;
  export default styles;
}

declare module "katex/dist/fonts/*.woff2" {
  const font: Uint8Array<ArrayBuffer>;
  export default font;
}
