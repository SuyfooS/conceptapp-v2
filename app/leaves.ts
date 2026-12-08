import {
  type _Translator,
  type Messages,
  type NamespaceKeys,
  type NestedKeyOf,
  type NestedValueOf,
  useTranslations,
} from "next-intl";

/** A namespace of messages/he.json, as `useTranslations` takes it. */
export type Namespace = NamespaceKeys<Messages, NestedKeyOf<Messages>>;

type Under<N extends Namespace> = NestedValueOf<Messages, N>;

/** The words right under a namespace: its keys whose value is a sentence. */
export type LeafOf<N extends Namespace> = {
  [K in keyof Under<N> & string]: Under<N>[K] extends string ? K : never;
}[keyof Under<N> & string];

/**
 * A few words of a namespace: a call with one of them, and nothing else (no
 * `rich`, `markup`, `raw` or `has`), so it can't stand for a whole
 * namespace's translator in a helper that reads more.
 */
export type Leaves<N extends Namespace, L extends LeafOf<N>> = (
  ...args: Parameters<_Translator<Pick<Under<N>, L>>>
) => string;

/**
 * A translator for a few words of a namespace, named here, where the rest of
 * the namespace isn't on this screen (fix F8): only these words go to the
 * browser, since the map of each area's words reads the list
 * (tooling/client-messages.ts), and TypeScript holds every call to them, so a
 * word not listed fails the typecheck. Over the whole tree, as in the tests,
 * it reads what `useTranslations(namespace)` reads: it is that translator,
 * typed down to a call with the listed words.
 */
export function useLeaves<N extends Namespace, const L extends LeafOf<N>>(
  namespace: N,
  _leaves: readonly L[],
): Leaves<N, L> {
  return useTranslations(namespace) as unknown as Leaves<N, L>;
}
