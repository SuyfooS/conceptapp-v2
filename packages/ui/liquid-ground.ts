/**
 * For the wrapper of a whole page outside AppShell, with a `LiquidFlow`
 * (@ui/liquid) as its first child: the same ground and panes as the app's own
 * screens. A file of its own, since a server component can't read a value
 * from a client one.
 */
export const liquidGround = "liquid-app relative isolate min-h-dvh bg-bg";
