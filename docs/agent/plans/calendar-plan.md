# The events calendar ("יומן אירועים")

Written 26 December 2026, from Orel's request of that day: an events calendar, managing events and
reminders, all through the app. Built in one PR (`20261226000100_calendar_module.sql`,
`20261226000200_calendar.sql`, `modules/calendar`, `/calendar`). Not here: a missed-call message and
WhatsApp, which Orel left for later; nothing in this module depends on either.

## What it does

- A month (`/calendar`) with the chosen day's events beside or under it, the paid Israeli holidays
  marked, and a way to add an event on that day.
- An event has a name, a day and maybe hours (or whole days, up to 61), a place, a note, who it is
  for, whether it repeats, and up to three reminders.
- Reminders come through the app's own notifications: a line in the inbox and, for whoever turned
  the phone on, a push. They have their own group ("יומן") in each person's choices, and quiet hours
  apply.
- Today shows the day's events in one row, and the side menu leads to the calendar.

## The choices, each a default to ask Orel

| Choice | What was built | Other way |
|---|---|---|
| Who adds the business's events | owners and managers (`calendar.edit`); an owner changes it per role | everyone |
| Who sees the calendar | the whole staff (`calendar.view`); accountants never | managers only |
| Who an event is for | the whole team, named people, whoever manages the calendar, or its maker alone | always the whole team |
| A person's own events | anyone on the staff may keep them; no owner, no log and no ConceptApp team member sees them | none |
| Repeating | every week, month or year, with or without an end; a change or deletion is of every time | changing one time only |
| Reminder times | at the time, 30 minutes, an hour, a day, a week, 30 days before; whole days count from 09:00 | any number of minutes |
| Telling people about an event | when its time changes or it is deleted, always; when it is added, if whoever adds it asks (the coordinator's pick of 26 December, for Orel to change) | always, or never |
| Deleting | one press, with an undo on the event's screen for up to 10 minutes, while it stays open; gone for good a day later | a second press |
| Where it is on | every template and business, the demos with four sample events | switched on per business |
| The tab bar | no tab, as it is full; Today and the side menu | in place of another tab |

## Rules in the database

- Days and hours are the business's own clock, never instants, so 10:00 stays 10:00 across a clock
  change. Monthly from the 31st falls on a shorter month's last day.
- RLS decides who sees each event. Writes go through `save_`, `remove_` and
  `restore_calendar_event` under the person's own session, never a view session. A save from a
  screen drawn before someone else's change is refused.
- `private.run_calendar_reminders` runs in the notifications' minute job. It writes each reminder
  once, at most an hour late, to those who see the event. A demo business gets none. Changing when
  an event is settles its lines still ahead and tells again if one is due; changing who it is for
  settles those of whoever it left; a new name is put in the lines. Deleting settles them all, and
  undoing brings them back.
- News of an event (`20261226000300_calendar_news.sql`) is told to those it is for but whoever did
  it; what is no longer so is settled first. A series ended before now is cancelled. A deletion's push waits a minute, so an undo comes first.
- A person keeps up to 500 events of their own, counted apart from the business's 5,000.

## Later, on a trigger

Cancelling or changing one
time of a repeating event; an event for a department; the hour of whole-day reminders as a setting; sharing with a phone's own calendar (an .ics address);
events from the schedule or lists shown in the month; WhatsApp reminders, if WhatsApp is ever added.
