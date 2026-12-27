# The register ("קופה")

Orel, 23 and 27 December 2026: a register of our own, on a tablet and a computer only, that
grows into a full till with a licensed company making its receipts. He approved the design
(the sample at `/design/register`, #382) and asked to go on into the app itself.

## The phases, each its own PR

| | What | State |
| --- | --- | --- |
| R0 | The sample at `/design/register`, in memory | built (#382) |
| R1 | The database: sales, payments, refunds, the day's close, the settings and the two keys. Off everywhere | built |
| R2 | The sample's screens on R1, at a route of their own, and their way in for whoever holds the register. A phone is told to open it on a larger screen | next |
| R3 | An order of waiter mode paid at the register | after R2 |
| R4 | A licensed provider makes the receipts and clears the cards | waits for Orel and the provider |

**No real business sells through it before R4.** A sale here isn't a receipt or a tax document,
and "card" is only what the seller says the terminal took. Card details never pass through us.
Before R4: the provider's answers in writing, the accountant's, and a security test by
someone outside.

## What R1 holds (`20261227000200_register.sql`)

- **A sale** is saved whole by a key the device made. Its lines' names, prices and choices are
  frozen from the business's own menu; the database counts the total. A second device can't
  save over a change it hasn't seen (`revision`).
- **A payment** is one row, written once however many times it is sent. A cancel or a refund is
  another row under zero, on the day it happens. No payment is ever changed or deleted.
- **The day** has its running number, what the drawer opened with, and what was counted beside
  what it should hold. A closed day takes no money; it opens again the same day only.
- **Who:** `register.view` sells and takes payments; `register.edit` refunds, cancels, closes
  and reads the sums. Managers and owners by default, workers when the owner gives it.
- **Privacy:** a customer's name and note go after 90 days. The activity log has sums, never a
  name.

## Defaults taken, for Orel to change

- Workers don't sell until the owner gives them the register.
- Names are erased after 90 days.
- A refund is of the whole sale, the way each payment came.
- The customer's name is always asked (his own words, 27 December).

## What the three reviews left for R2 and before R4 (27 December 2026)

Fixed in R1: a day's end is kept as it starts, so a change of the setting never brings a closed
day back; a saved bill made smaller is in the log; closing checks the drawer the screen showed;
a payment app, a bank transfer and "other" are kept too; every ledger row says what it is.

For R2:
- Which ways to pay a business offers (a setting; meal cards on only for places that sell food).
- What the drawer opens with, asked as the day starts and fixable until it closes.
- Saving and paying a simple sale in one call, so it is one trip to the server.
- Who opened a sale and who took each payment, cancelled sales and payments, typed prices and
  discounts, shown to whoever runs the register. Sellers do see today's sales and their sums.
- "סיכום מכירה" and "זו לא קבלה" wherever the sample says "קבלה"; the words "סועדים" and "ישיבה
  במקום" from the business's wording; no customer's details typed as an item's name (item names
  stay after 90 days).
- Every server action refuses while viewing as someone else.
- Switching the module on for a business that isn't a demo says that it makes no receipts.

Before a real business: cash put in and taken out of the drawer, two drawers in one business
(a day is one for the whole business now), and VAT per item (the accountant's question).

## Open

- May whoever took a payment by mistake cancel it while the bill is still open, or a manager
  only (as now)?
- Does a shop also ask for the customer's name in every sale?

- The menu is edited only where taking orders is on. A shop that wants the register alone needs
  the menu's editor too: R2 opens it for either module.
- A refund of one item, tips, and a barcode: after R2, when a business asks.
