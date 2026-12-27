# Payslips and pension reports: the plan

26 December 2026. Orel asked for payslips and pension reports all through the app, ready for
the state and the accountant. This replaces one line of the payroll design (#76), which left
tax, National Insurance and net pay to the accountant's software. The hours engine, its file
and closing a month stay as they are: the payslip starts from them.

Orel chose the same day: the app works the payslip out and makes it. An accountant approves
each month, and the app prepares what the state and the funds need. The
business or its accountant sends it. The app sends nothing to an authority itself.

## What exists already

- Hours by rate, holiday pay, wages by date, days away, a month closed for payroll
  (`@domain/payroll`, `/clock/pay`).
- The hiring file: ID, bank, address, pension fund, sealed (`employee_files`, off everywhere).
- Documents to a person, kept, opened and logged (`documents`, category `payslip`), and the
  accountant's role.

## Phases

| | What | State |
|---|---|---|
| S1 | The engine (`payslip-law.ts`, `payslip.ts`, `pension-due.ts`, `payroll-reports.ts`), the readings, and mock screens at `/design/shell/clock/pay/payslips` | built (#375) |
| S2 | The details a payslip needs and the app lacks, in the database (`20261226000500_payslip_details.sql`, `@domain/payslip-details`, `@db/payslip-details`): the employer's number and address, Form 101's figures (credit points, second job, certificate), sex, pensions drawn, pension terms, travel, sick and vacation balances, each from the month it changed | built |
| S2b | The screens that enter them, with mock data at `/design/shell/clock/pay/payslips/details`, for Orel to approve: the business's own part with travel and pension for everyone, then each person's, asked only for what differs (`@domain/payslip-forms`) | built as mock screens |
| S2c | The same screens for real: the defaults kept in the database from the month they changed, the routes and actions behind the file's step-up | needs Orel on S2b |
| S3 | The month's payslips in the database: made from a closed month, approved, frozen with their figures, corrected by a new one and never edited; the screens for real | needs S2 |
| S4 | The payslip as a PDF with every line the Wage Protection Law's schedule lists, sent through documents | needs S3 |
| S5 | Files: the employers' interface for the funds, National Insurance's monthly report per employee, Form 126 | needs S3, and the test tools |
| S6 | The year: tax by the year so far, Form 106 | needs S3 |

No real business gets a payslip before a payroll accountant has checked the readings
(`payslip-readings.ts`), a month worked out side by side with their own software, and 2027's
figures.

## What S2 left for later (its reviews, 26 December 2026)

- **S3:** a payslip waits for what nobody said (`termsNotSaid`) and for a start date nobody
  confirmed: a period with source `joined` is the day someone joined the app, not the day
  they were hired, and the pension's wait and vacation count from it. A returned or outdated
  101 (`tax_status`) is said too. The action that writes asks for the file's step-up.
- **S3:** hourly workers only in the first stage (Orel, 26 December 2026, on the decision
  card). Whoever is paid by the month stays in the payroll software the business uses now, so
  the list needs a way to say "their payslip is made elsewhere".
- **S3:** a sole owner on a salary can't prepare their own, nor anyone an accountant's here:
  the screen says those payslips are made elsewhere.
- **S5:** the employer's file number at National Insurance, once its format is read.
- **S6:** a business that joins inside a tax year needs, per person, what was paid and withheld
  since January, or starts in January: a question for Orel before S6.
- **To confirm with the accountant:** whether a certificate's amount is by the month or the
  whole period; a second job that keeps part of National Insurance's reduced rate; a monthly
  travel pass for part of a month; sick pay better than the law's.

## What S2b left for later (its reviews, 26 December 2026)

- **S2c:** the business's defaults have no place in the database yet. A person with none of
  their own takes the default at the moment a payslip is made, so the default is dated too.
- **S3:** convalescence pay, and vacation days a year by seniority.
- **S4:** the employer's legal name (it may differ from the name on screen) and the withholding
  file number.
- **Each January:** the 101's figures end with the year: offer last year's, to check against
  the new form.
- **To confirm with the accountant:** the wording of the disability pension's exemption, credit
  points worked out from the form's boxes (a calculator may come later), and the industries
  whose own order gives more pension than the general one.

## The rules, and where they were read (26 December 2026)

- **Income tax 2026:** the brackets widened on 30.3.2026, back to 1.1.2026; a credit point is
  242 ₪. [Notice to employers](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/employers-info-300326-1/he/IncomeTax_IncomeTaxEmployersInfo_employers-info-300326-1.pdf),
  [monthly deductions booklet](https://claltax.com/wp-content/uploads/2026/04/generalInformation_income-tax-monthly-deductions-booklet_monthly-deductions-booklet-2026.pdf).
- **National Insurance 2026:** 4.27% and 12.17% from the employee, 4.51% and 7.6% from the
  employer, 7,703 ₪ and 51,910 ₪; minors pay nothing and their employer 0.61% and 2.12%.
  [Rates](https://www.btl.gov.il/Insurance/Rates/Pages/zmani.aspx). The page gives the
  employee's rate whole; its split (1.04% and 3.23%, 7% and 5.17%) was read from a secondary
  source and adds up to it.
- **2027:** not in the table. The average wage isn't published, and the order keeping today's
  reduced rates is a [draft](https://eco24.co.il/articles/national-insurance-2027-extension-draft-order-2026/).
  A January 2027 payslip can't be made until a row is added.
- **Pension:** 6%, 6.5% and 6%; from 21 and 20; after six months, or from day one for someone
  who came with a pension; up to the average wage; paid within 7 business days and by the 15th.
  [Kol Zchut](https://www.kolzchut.org.il/he/%D7%97%D7%95%D7%91%D7%AA_%D7%91%D7%99%D7%98%D7%95%D7%97_%D7%A4%D7%A0%D7%A1%D7%99%D7%95%D7%A0%D7%99_%D7%9C%D7%A2%D7%95%D7%91%D7%93%D7%99%D7%9D).
- **The funds' file:** XML, employers' interface version 006, with changes in force from
  1.1.2027. [Circular, 26.3.2026](https://www.gov.il/BlobFolder/dynamiccollectorresultitem/regulation-legislation26326/he/uniform_protocol_update_26.3.2026%20[PDF].pdf).
- **National Insurance's reports:** a monthly report per employee by the 15th, and 126 through
  the year. [Circular 651](https://www.btl.gov.il/%D7%98%D7%A4%D7%A1%D7%99%D7%9D%20%D7%95%D7%90%D7%99%D7%A9%D7%95%D7%A8%D7%99%D7%9D/Documents/t651.pdf).
- **Form 126 to the tax authority:** fixed-width text, 966 characters a record.
  [Structure for 2025](https://www.gov.il/BlobFolder/service/report126/he/Service_Pages_Income_tax_annual-report-2026_126-2025-ACC.pdf).
- **A payslip on screen instead of paper:** the employee's written consent, access for them
  alone, printable, kept seven years.
  [The draft regulations of 2014](https://main.knesset.gov.il/Activity/committees/Labor/Regulation/kalkala220514.pdf);
  the final text is still to be read before S4.

## Still to check

- Whether payroll software must be registered with the Tax Authority, as bookkeeping software
  is: nothing read said so either way. To ask the Authority before S3 reaches a business.
- That 47% is taken with no Form 101 (the tax regulations' page couldn't be opened here), and
  the month of a minor's 18th birthday. That a second employer's own National Insurance
  keeps its reduced bracket (reading 7).
- Taking Form 101 on screen needs the Tax Authority's
  [approval of the system](https://www.gov.il/he/service/itc-application-for-electronic-101): before S2's.
- Not worked out: the employer's pension payments past the exempt ceiling (flagged, and
  blocks approval), the severance ceiling, the earlier months of a pension whose first
  payment was held (flagged), foreign workers, controlling shareholders, someone past retirement age with no
  old-age pension, a woman's and a man's ages between the two retirement ages, tax on
  benefits, and pay back for a month corrected later.
