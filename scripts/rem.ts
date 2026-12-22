/**
 * The style sheets are written in pixels, as measured on a window of ordinary
 * size. This turns them into `rem` on the way to the browser, so that the size
 * of the root (`--ui`, see src/ui/size.ts) scales the whole interface at once:
 * letters, margins, pictures and all.
 *
 * Hairlines keep their pixels. So do the widths at which the layout changes,
 * which are not declarations: a media query knows nothing of the root's size.
 */
export function rem(value: string): string {
  // A picture written in the sheet is not a length: it goes by untouched.
  return value.replace(/url\("[^"]*"\)|(?<![\w.#-])(-?)(\d*\.?\d+)px\b/g, (found, sign: string | undefined, n: string | undefined) => (n === undefined || Number(n) < 3 ? found : `${sign}${+(Number(n) / 16).toFixed(5)}rem`));
}

/** The same, as a plugin of PostCSS. */
export const inRem = {
  postcssPlugin: 'px-to-rem',
  Once(root: { walkDecls(each: (declaration: { value: string }) => void): void }): void {
    root.walkDecls((declaration) => {
      declaration.value = rem(declaration.value);
    });
  },
};
