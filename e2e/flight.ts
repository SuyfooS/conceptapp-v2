/*
 * What a page sent the browser beside its HTML: the RSC payload ("flight")
 * of the document, read from the navigation's own HTML
 * (`(await page.goto(url)).text()`), where each part is a script
 * `self.__next_f.push([1, "…"])`. Reading `self.__next_f` in the page is not
 * enough: Next stops keeping the pushes once the page hydrates. A copy of
 * the measuring's own reader (measure/collect.ts, `flightOf`), as nothing
 * here may import measure/.
 */

const FLIGHT_SCRIPT =
  /<script\b[^>]*>self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g;

/** The document's flight: its text parts, decoded and joined in order. */
export function flightOf(html: string): string {
  let payload = "";
  for (const match of html.matchAll(FLIGHT_SCRIPT)) {
    const chunk = JSON.parse(match[1] ?? "[]") as unknown[];
    if (chunk[0] === 1 && typeof chunk[1] === "string") payload += chunk[1];
  }
  return payload;
}

/** How many times `part` appears in `text`. */
export const timesIn = (text: string, part: string) =>
  text.split(part).length - 1;
