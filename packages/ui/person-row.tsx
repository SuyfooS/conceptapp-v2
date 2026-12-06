import { UserRound } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import {
  AVATAR_PIXELS,
  Avatar,
  AvatarPhoto,
  type AvatarSize,
  avatarAria,
} from "./avatar";
import { cn } from "./cn";
import { RowChevron } from "./row-chevron";

/** The neutral face's size and its icon's, beside `.avatar-face`. */
const FACE: Record<AvatarSize, string> = {
  sm: "size-8 [&_svg]:size-4",
  md: "size-10 [&_svg]:size-5",
  xl: "size-24 [&_svg]:size-10",
};

/**
 * A person's avatar, or a neutral face when nobody wrote a name down. A
 * photo shows either way.
 */
export function PersonAvatar({
  name,
  photo,
  size = "md",
  label,
  className,
}: {
  name: string | null;
  photo?: string | null;
  size?: AvatarSize;
  /** What its control does, when the avatar is all the control holds. */
  label?: string;
  className?: string;
}) {
  if (name?.trim()) {
    return (
      <Avatar
        name={name}
        photo={photo}
        size={size}
        label={label}
        className={className}
      />
    );
  }
  return (
    <span
      {...avatarAria(label)}
      className={cn("avatar-face", FACE[size], className)}
    >
      <UserRound />
      {photo ? <AvatarPhoto photo={photo} sizes={AVATAR_PIXELS[size]} /> : null}
    </span>
  );
}

/** People as a grouped list: one soft card, with hairlines from the text on. */
export function PersonList({ className, ...props }: ComponentProps<"ul">) {
  return (
    <ul
      className={cn(
        "overflow-hidden rounded-card bg-surface shadow-card",
        className,
      )}
      {...props}
    />
  );
}

export type PersonRowProps = {
  /** Whose avatar to show; null draws a neutral face. */
  name: string | null;
  /** Their photo, over the initials or the face. */
  photo?: string | null;
  title: ReactNode;
  subtitle?: ReactNode;
  /** A badge or value at the end of the row. */
  trailing?: ReactNode;
  /** Under the text, lined up with it: an action on this person. */
  below?: ReactNode;
  /**
   * Where the person's own page is. The row's top line becomes the link;
   * `below` stays outside it, since an action can't sit inside a link.
   */
  href?: string;
  /** Pressing the link, as a sheet that closes on a choice needs. */
  onClick?: () => void;
  className?: string;
} & {
  /**
   * Marks on the row's `li`, where a screen finds the row again: the team's
   * `data-team-row`, whose row takes the focus once a press drew it.
   */
  [mark: `data-${string}`]: string | undefined;
};

/** One person in a PersonList. */
export function PersonRow({
  name,
  photo,
  title,
  subtitle,
  trailing,
  below,
  href,
  onClick,
  className,
  ...marks
}: PersonRowProps) {
  // The styles are app/globals.css's classes, as ListRow's are: `person-row`,
  // the hairline after the avatar (`row-line-lead`), `person-row-link` with
  // `row-press`, and the words' `row-text`, `row-title` and `row-sub`.
  const top = (
    <>
      <PersonAvatar name={name} photo={photo} />
      <span className="row-text">
        <span className="row-title">{title}</span>
        {subtitle ? <span className="row-sub">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
    </>
  );
  return (
    <li
      {...marks}
      className={cn(
        "person-row row-line-lead",
        // A link fills the row, so its hover reaches the edges.
        href ? "p-0" : "px-4 py-2.5",
        className,
      )}
    >
      {href ? (
        <Link
          href={href}
          onClick={onClick}
          className="person-row-link row-press"
        >
          {top}
          <RowChevron />
        </Link>
      ) : (
        <div className="flex items-center gap-3">{top}</div>
      )}
      {below ? (
        <div className={href ? "pe-4 ps-[68px] pb-2.5" : "ps-[52px]"}>
          {below}
        </div>
      ) : null}
    </li>
  );
}
