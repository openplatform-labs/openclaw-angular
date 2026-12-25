import amsRegular from "katex/dist/fonts/KaTeX_AMS-Regular.woff2" with { loader: "binary" };
import caligraphicBold from "katex/dist/fonts/KaTeX_Caligraphic-Bold.woff2" with {
  loader: "binary",
};
import caligraphicRegular from "katex/dist/fonts/KaTeX_Caligraphic-Regular.woff2" with {
  loader: "binary",
};
import frakturBold from "katex/dist/fonts/KaTeX_Fraktur-Bold.woff2" with { loader: "binary" };
import frakturRegular from "katex/dist/fonts/KaTeX_Fraktur-Regular.woff2" with { loader: "binary" };
import mainBold from "katex/dist/fonts/KaTeX_Main-Bold.woff2" with { loader: "binary" };
import mainBoldItalic from "katex/dist/fonts/KaTeX_Main-BoldItalic.woff2" with { loader: "binary" };
import mainItalic from "katex/dist/fonts/KaTeX_Main-Italic.woff2" with { loader: "binary" };
import mainRegular from "katex/dist/fonts/KaTeX_Main-Regular.woff2" with { loader: "binary" };
import mathBoldItalic from "katex/dist/fonts/KaTeX_Math-BoldItalic.woff2" with { loader: "binary" };
import mathItalic from "katex/dist/fonts/KaTeX_Math-Italic.woff2" with { loader: "binary" };
import sansSerifBold from "katex/dist/fonts/KaTeX_SansSerif-Bold.woff2" with { loader: "binary" };
import sansSerifItalic from "katex/dist/fonts/KaTeX_SansSerif-Italic.woff2" with {
  loader: "binary",
};
import sansSerifRegular from "katex/dist/fonts/KaTeX_SansSerif-Regular.woff2" with {
  loader: "binary",
};
import scriptRegular from "katex/dist/fonts/KaTeX_Script-Regular.woff2" with { loader: "binary" };
import size1Regular from "katex/dist/fonts/KaTeX_Size1-Regular.woff2" with { loader: "binary" };
import size2Regular from "katex/dist/fonts/KaTeX_Size2-Regular.woff2" with { loader: "binary" };
import size3Regular from "katex/dist/fonts/KaTeX_Size3-Regular.woff2" with { loader: "binary" };
import size4Regular from "katex/dist/fonts/KaTeX_Size4-Regular.woff2" with { loader: "binary" };
import typewriterRegular from "katex/dist/fonts/KaTeX_Typewriter-Regular.woff2" with {
  loader: "binary",
};
import katexStyles from "katex/dist/katex.min.css" with { loader: "text" };

export { katexStyles };

/** The fonts of the stylesheet, by the path it names. They are part of the lazy math chunk. */
export const katexFonts: Readonly<Record<string, Uint8Array<ArrayBuffer> | undefined>> = {
  "fonts/KaTeX_AMS-Regular.woff2": amsRegular,
  "fonts/KaTeX_Caligraphic-Bold.woff2": caligraphicBold,
  "fonts/KaTeX_Caligraphic-Regular.woff2": caligraphicRegular,
  "fonts/KaTeX_Fraktur-Bold.woff2": frakturBold,
  "fonts/KaTeX_Fraktur-Regular.woff2": frakturRegular,
  "fonts/KaTeX_Main-Bold.woff2": mainBold,
  "fonts/KaTeX_Main-BoldItalic.woff2": mainBoldItalic,
  "fonts/KaTeX_Main-Italic.woff2": mainItalic,
  "fonts/KaTeX_Main-Regular.woff2": mainRegular,
  "fonts/KaTeX_Math-BoldItalic.woff2": mathBoldItalic,
  "fonts/KaTeX_Math-Italic.woff2": mathItalic,
  "fonts/KaTeX_SansSerif-Bold.woff2": sansSerifBold,
  "fonts/KaTeX_SansSerif-Italic.woff2": sansSerifItalic,
  "fonts/KaTeX_SansSerif-Regular.woff2": sansSerifRegular,
  "fonts/KaTeX_Script-Regular.woff2": scriptRegular,
  "fonts/KaTeX_Size1-Regular.woff2": size1Regular,
  "fonts/KaTeX_Size2-Regular.woff2": size2Regular,
  "fonts/KaTeX_Size3-Regular.woff2": size3Regular,
  "fonts/KaTeX_Size4-Regular.woff2": size4Regular,
  "fonts/KaTeX_Typewriter-Regular.woff2": typewriterRegular,
};
