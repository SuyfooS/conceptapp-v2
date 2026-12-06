"use client";

import { firstShown } from "@domain/first-shown";
import { ListGroup } from "@ui/list-row";
import { PersonList, PersonRow } from "@ui/person-row";
import { ShowRest, useShowRest } from "@ui/show-rest";
import { useTranslations } from "next-intl";

const PEOPLE = ["person1", "person2", "person3"] as const;
type Person = (typeof PEOPLE)[number];
type Demo = "inside" | "under";

/** A person's row in one demo: where its press puts the focus. */
const personRow = (demo: Demo, key: Person) =>
  `[data-gallery-person="${demo}-${key}"]`;

/**
 * The gallery's "show the rest" press (`@ui/show-rest`), in the forms the
 * screens' lists use: an item of the list inside its card (the console), a
 * pill under the card (the team's lists), and busy in a card's row under a
 * list (the team's hours and availability, while they draw). The console's
 * table form, a press under the table, is the screen's own. Each demo shows its
 * first person and puts two behind its press; pressed, it is busy while it
 * draws them, then gives the focus to the first it drew. Each keeps its own
 * window. Nothing is stored: a reload starts closed.
 */
export function GalleryShowRest() {
  const t = useTranslations("design");
  const more = useTranslations("app.team.members");
  const inside = useShowRest();
  const under = useShowRest();
  const a = firstShown(PEOPLE, inside.open, 1);
  const b = firstShown(PEOPLE, under.open, 1);
  const rows = (demo: Demo, keys: readonly Person[]) =>
    keys.map((key) => (
      <PersonRow
        key={key}
        data-gallery-person={`${demo}-${key}`}
        name={t(key)}
        title={t(key)}
        subtitle={t("sheetRole")}
      />
    ));
  const after = (demo: Demo) => () =>
    PEOPLE.slice(1).map((key) => personRow(demo, key));
  return (
    <div className="flex flex-col gap-6">
      {/* Inside its card, as an item of the list (the console's list). */}
      <PersonList aria-label={t("people")}>
        {rows("inside", a.shown)}
        {a.firstHidden ? (
          <ShowRest
            row="li"
            className="w-full"
            data-gallery-more="inside"
            label={more("showRest", { count: a.hidden })}
            focusAfter={after("inside")}
            showing={inside.showing}
            onShow={inside.show}
          />
        ) : null}
      </PersonList>
      {/* Under its card (the team's lists). */}
      <div className="flex flex-col gap-3">
        <PersonList aria-label={t("people")}>
          {rows("under", b.shown)}
        </PersonList>
        {b.firstHidden ? (
          <ShowRest
            variant="secondary"
            className="w-full"
            data-gallery-more="under"
            label={more("showRest", { count: b.hidden })}
            focusAfter={after("under")}
            showing={under.showing}
            onShow={under.show}
          />
        ) : null}
      </div>
      {/* Busy, as while it draws, in a card's row under a list (the team's
          hours, availability). */}
      <ListGroup>
        <ul aria-label={t("people")}>
          <PersonRow
            name={t("person1")}
            title={t("person1")}
            subtitle={t("sheetRole")}
          />
        </ul>
        <ShowRest
          row="div"
          className="w-full"
          data-gallery-more="busy"
          label={more("showRest", { count: 2 })}
          focusAfter={() => []}
          showing
          onShow={() => {}}
        />
      </ListGroup>
    </div>
  );
}
