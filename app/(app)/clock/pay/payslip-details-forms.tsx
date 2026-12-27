"use client";

import type { PayTerms, TaxForm } from "@domain/payslip-details";
import {
  type EmployerForm as EmployerFields,
  type FormErrors,
  type LeaveForm as LeaveFields,
  leaveForm,
  MANY_CREDIT_POINTS,
  type PensionForm as PensionFields,
  type PersonalForm as PersonalFields,
  parseEmployer,
  parseHundredths,
  parseLeave,
  parsePension,
  parsePersonal,
  parseTaxForm,
  parseTravel,
  pensionForm,
  personalForm,
  type TaxFormForm as TaxFields,
  type TravelForm as TravelFields,
  taxFormForm,
  travelForm,
} from "@domain/payslip-forms";
import { Button } from "@ui/button";
import { ChoiceMenu, choiceShown } from "@ui/choice-menu";
import { ChoiceList, ChoiceRow } from "@ui/choice-row";
import { Sheet } from "@ui/sheet";
import { Switch } from "@ui/switch";
import { ltrInputClass, TextField } from "@ui/text-field";
import { useTranslations } from "next-intl";
import {
  Fragment,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useMonthName } from "./pay-parts";
import { ltr, PensionValue, TravelValue } from "./payslip-details-parts";
import type { PayslipSheetState } from "./payslip-details-save";

/** What every part's form gets: the id its sheet's button sends, and the save. */
type FormProps<Form> = { id: string; save: (form: Form) => void };

/**
 * One part's fields and their errors. A press with something wrong says it
 * under its field and puts the focus on the first; a field typed in again
 * loses its error.
 */
function usePart<Form extends object>(
  initial: Form,
  read: (form: Form) => { ok: true } | { ok: false; errors: FormErrors<Form> },
  save: (form: Form) => void,
) {
  const box = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FormErrors<Form>>({});
  const [pressed, setPressed] = useState(0);
  useEffect(() => {
    if (pressed === 0) return;
    box.current
      ?.querySelector<HTMLElement>(
        '[aria-invalid="true"], [data-wrong="true"] input',
      )
      ?.focus();
  }, [pressed]);
  return {
    box,
    form,
    errors,
    set<Key extends keyof Form>(key: Key, value: Form[Key]) {
      setForm({ ...form, [key]: value });
      if (errors[key]) setErrors({ ...errors, [key]: undefined });
    },
    submit() {
      const result = read(form);
      if (!result.ok) {
        setErrors(result.errors);
        setPressed((count) => count + 1);
        return;
      }
      setErrors({});
      save(form);
    },
  };
}

function PartForm({
  id,
  part,
  children,
}: {
  id: string;
  part: { box: RefObject<HTMLFormElement | null>; submit: () => void };
  children: ReactNode;
}) {
  return (
    <form
      id={id}
      ref={part.box}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        part.submit();
      }}
    >
      {children}
    </form>
  );
}

/**
 * One part's sheet: its form, and under it, always in sight, the button that
 * saves it and why it wasn't saved. `children` draws the form with the id
 * the button sends.
 */
export function PartSheet({
  part,
  label,
  title,
  subtitle,
  state,
  children,
}: {
  part: string;
  /** What the button saves. */
  label: string;
  title: string;
  subtitle?: string;
  state: Pick<
    PayslipSheetState,
    "open" | "opened" | "saving" | "failure" | "close"
  >;
  children: (id: string) => ReactNode;
}) {
  const t = useTranslations("app.payslipDetails.sheet");
  const id = useId();
  return (
    <Sheet
      open={state.open === part}
      onOpenChange={(next) => {
        if (!next) state.close();
      }}
      title={title}
      subtitle={subtitle}
      closeLabel={t("close")}
      footer={
        <div className="flex flex-col gap-2">
          {state.failure ? (
            <p role="alert" className="px-1 font-medium text-danger">
              {state.failure}
            </p>
          ) : null}
          <Button type="submit" form={id} size="lg" loading={state.saving}>
            {t("save", { part: label })}
          </Button>
        </div>
      }
    >
      <Fragment key={state.opened}>{children(id)}</Fragment>
    </Sheet>
  );
}

function Choices<Value extends string>({
  legend,
  value,
  onChange,
  options,
  error,
  note,
}: {
  legend: string;
  value: Value | "";
  onChange: (value: Value) => void;
  options: { value: Value; title: string; hint?: ReactNode }[];
  error?: string;
  note?: string;
}) {
  const name = useId();
  return (
    <div data-wrong={error ? "true" : undefined}>
      <ChoiceList
        legend={legend}
        legendClassName="text-md"
        groupClassName="bg-elevated shadow-none"
        error={error}
        note={note}
      >
        {options.map((option) => (
          <ChoiceRow
            key={option.value}
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            title={option.title}
            hint={option.hint}
          />
        ))}
      </ChoiceList>
    </div>
  );
}

function NumberField({
  value,
  onChange,
  ...props
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "decimal" | "numeric" | "text";
}) {
  return (
    <TextField
      inputMode="decimal"
      autoComplete="off"
      dir="ltr"
      className={ltrInputClass}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    />
  );
}

function SwitchRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 px-1">
      <span className="flex flex-col">
        <span id={id} className="font-medium text-ink">
          {label}
        </span>
        <span id={`${id}-hint`} className="text-ink-2 text-sm">
          {hint}
        </span>
      </span>
      <Switch
        aria-labelledby={id}
        aria-describedby={`${id}-hint`}
        checked={checked}
        onChange={onChange}
      />
    </div>
  );
}

export function EmployerForm({
  kept,
  id,
  save,
}: FormProps<EmployerFields> & { kept: EmployerFields | null }) {
  const t = useTranslations("app.payslipDetails");
  const part = usePart(
    kept ?? { number: "", address: "" },
    parseEmployer,
    save,
  );
  const { form, errors, set } = part;
  return (
    <PartForm id={id} part={part}>
      <NumberField
        label={t("employer.number")}
        hint={t("employer.numberHint")}
        inputMode="numeric"
        value={form.number}
        onChange={(value) => set("number", value)}
        error={errors.number ? t("errors.employer.number") : undefined}
      />
      <TextField
        label={t("employer.address")}
        autoComplete="off"
        value={form.address}
        onChange={(event) => set("address", event.target.value)}
        error={errors.address ? t("errors.employer.address") : undefined}
      />
    </PartForm>
  );
}

export function TaxFormForm({
  kept,
  month,
  id,
  save,
}: FormProps<TaxFields> & { kept: TaxForm | null; month: string }) {
  const t = useTranslations("app.payslipDetails");
  const monthName = useMonthName();
  const toError = useId();
  // The certificate ends in the month being filled or after it, in its year.
  const first = Number(month.slice(5, 7));
  const months = Array.from({ length: 13 - first }, (_, index) => {
    const number = first + index;
    return {
      key: String(number),
      label: monthName(
        `${month.slice(0, 4)}-${String(number).padStart(2, "0")}`,
      ),
    };
  });
  const part = usePart(
    taxFormForm(kept),
    (form) => parseTaxForm(form, month),
    save,
  );
  const { form, errors, set } = part;
  return (
    <PartForm id={id} part={part}>
      <Choices
        legend={t("taxForm.job")}
        value={form.job}
        onChange={(job) => set("job", job)}
        options={[
          {
            value: "main",
            title: t("taxForm.main"),
            hint: t("taxForm.mainHint"),
          },
          {
            value: "second",
            title: t("taxForm.second"),
            hint: t("taxForm.secondHint"),
          },
        ]}
        error={errors.job ? t("errors.taxForm.job") : undefined}
      />
      {form.job === "main" ? (
        <div className="flex flex-col gap-1.5">
          <NumberField
            label={t("taxForm.points")}
            hint={t.rich("taxForm.pointsHint", { ltr })}
            value={form.points}
            onChange={(value) => set("points", value)}
            error={errors.points ? t("errors.taxForm.points") : undefined}
          />
          <p aria-live="polite" className="px-1 font-medium text-warning">
            {(parseHundredths(form.points) ?? 0) > MANY_CREDIT_POINTS
              ? t("taxForm.pointsMany")
              : null}
          </p>
        </div>
      ) : null}
      {form.job === "second" ? (
        <Choices
          legend={t("taxForm.elsewhere")}
          value={form.elsewhere}
          onChange={(value) => set("elsewhere", value)}
          options={[
            {
              value: "yes",
              title: t("taxForm.elsewhereYes"),
              hint: t("taxForm.elsewhereYesHint"),
            },
            {
              value: "no",
              title: t("taxForm.elsewhereNo"),
              hint: t("taxForm.elsewhereNoHint"),
            },
          ]}
          error={errors.elsewhere ? t("errors.taxForm.elsewhere") : undefined}
        />
      ) : null}
      {form.job === "" ? null : (
        <SwitchRow
          label={t("taxForm.certificate")}
          hint={t("taxForm.certificateHint")}
          checked={form.certificate}
          onChange={(value) => set("certificate", value)}
        />
      )}
      {form.job !== "" && form.certificate ? (
        <>
          <NumberField
            label={t("taxForm.rate")}
            value={form.rate}
            onChange={(value) => set("rate", value)}
            error={errors.rate ? t("errors.taxForm.rate") : undefined}
          />
          <Choices
            legend={t("taxForm.limit")}
            value={form.limit}
            onChange={(value) => set("limit", value)}
            options={[
              { value: "yes", title: t("taxForm.limitYes") },
              { value: "no", title: t("taxForm.limitNo") },
            ]}
            error={errors.limit ? t("errors.taxForm.limit") : undefined}
          />
          {form.limit === "yes" ? (
            <NumberField
              label={t("taxForm.upTo")}
              hint={t("taxForm.upToHint")}
              value={form.upTo}
              onChange={(value) => set("upTo", value)}
              error={errors.upTo ? t("errors.taxForm.upTo") : undefined}
            />
          ) : null}
          <div className="flex flex-col px-1">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-ink">{t("taxForm.to")}</span>
              <ChoiceMenu
                label={`${t("taxForm.to")}: ${choiceShown(months, form.to, t("taxForm.toPick"))}`}
                value={form.to}
                options={months}
                placeholder={t("taxForm.toPick")}
                onChange={(value) => set("to", value)}
                invalid={errors.to === true}
                describedBy={errors.to ? toError : undefined}
              />
            </div>
            {errors.to ? (
              <p id={toError} role="alert" className="text-danger text-sm">
                {t("errors.taxForm.to")}
              </p>
            ) : null}
          </div>
        </>
      ) : null}
    </PartForm>
  );
}

export function PersonalForm({
  kept,
  asked,
  id,
  save,
}: FormProps<PersonalFields> & {
  kept: PayTerms | null;
  /** Whether to ask if they retired (`asksRetired`). */
  asked: boolean;
}) {
  const t = useTranslations("app.payslipDetails");
  const part = usePart(
    personalForm(kept),
    (form) => parsePersonal(form, asked),
    save,
  );
  const { form, errors, set } = part;
  return (
    <PartForm id={id} part={part}>
      <Choices
        legend={t("personal.sex")}
        value={form.sex}
        onChange={(sex) => set("sex", sex)}
        options={[
          { value: "female", title: t("personal.female") },
          { value: "male", title: t("personal.male") },
        ]}
        error={errors.sex ? t("errors.personal.sex") : undefined}
      />
      {asked ? (
        <Choices
          legend={t("personal.retired")}
          value={form.retired}
          onChange={(retired) => set("retired", retired)}
          options={[
            { value: "no", title: t("personal.retiredNo") },
            { value: "yes", title: t("personal.retiredYes") },
          ]}
          error={errors.retired ? t("errors.personal.retired") : undefined}
        />
      ) : null}
      <Choices
        legend={t("personal.benefit")}
        value={form.benefit}
        onChange={(benefit) => set("benefit", benefit)}
        options={(["none", "oldAgePension", "disabilityPension"] as const).map(
          (value) => ({
            value,
            title: t(`personal.${value}`),
            hint:
              value === "disabilityPension"
                ? t("personal.disabilityHint")
                : undefined,
          }),
        )}
        error={errors.benefit ? t("errors.personal.benefit") : undefined}
        note={t("personal.benefitHint")}
      />
    </PartForm>
  );
}

/** `everyone` is the business's default, for a person; absent when this sets it. */
export function PensionForm({
  kept,
  everyone = null,
  id,
  save,
}: FormProps<PensionFields> & {
  kept: PayTerms["pension"];
  everyone?: PayTerms["pension"];
}) {
  const t = useTranslations("app.payslipDetails");
  const part = usePart(
    pensionForm(kept, everyone !== null),
    parsePension,
    save,
  );
  const { form, errors, set } = part;
  return (
    <PartForm id={id} part={part}>
      <Choices
        legend={t("pension.by")}
        value={form.by}
        onChange={(by) => set("by", by)}
        options={[
          ...(everyone
            ? [
                {
                  value: "business" as const,
                  title: t("pension.business"),
                  hint: <PensionValue pension={everyone} />,
                },
              ]
            : []),
          {
            value: "order",
            title: t("pension.order"),
            hint: t.rich("pension.orderHint", { ltr }),
          },
          {
            value: "contract",
            title: t("pension.contract"),
            hint: t("pension.contractHint"),
          },
        ]}
        error={errors.by ? t("errors.pension.by") : undefined}
      />
      {form.by === "contract" ? (
        <>
          {(["employee", "employer", "severance"] as const).map((key) => (
            <NumberField
              key={key}
              label={t(`pension.${key}`)}
              hint={t.rich(`pension.${key}Hint`, { ltr })}
              value={form[key]}
              onChange={(value) => set(key, value)}
              error={errors[key] ? t(`errors.pension.${key}`) : undefined}
            />
          ))}
          <NumberField
            label={t("pension.wait")}
            hint={t.rich("pension.waitHint", { ltr })}
            inputMode="numeric"
            value={form.wait}
            onChange={(value) => set("wait", value)}
            error={errors.wait ? t("errors.pension.wait") : undefined}
          />
          <SwitchRow
            label={t("pension.pastAverage")}
            hint={t("pension.pastAverageHint")}
            checked={form.pastAverage}
            onChange={(value) => set("pastAverage", value)}
          />
        </>
      ) : null}
    </PartForm>
  );
}

/** `everyone` is the business's default, for a person; absent when this sets it. */
export function TravelForm({
  kept,
  everyone = null,
  id,
  save,
}: FormProps<TravelFields> & {
  kept: PayTerms["travel"];
  everyone?: PayTerms["travel"];
}) {
  const t = useTranslations("app.payslipDetails");
  const part = usePart(travelForm(kept, everyone !== null), parseTravel, save);
  const { form, errors, set } = part;
  return (
    <PartForm id={id} part={part}>
      <Choices
        legend={t("travel.by")}
        value={form.by}
        onChange={(by) => set("by", by)}
        options={[
          ...(everyone
            ? [
                {
                  value: "business" as const,
                  title: t("travel.business"),
                  hint: <TravelValue travel={everyone} />,
                },
              ]
            : []),
          { value: "day", title: t("travel.day") },
          {
            value: "month",
            title: t("travel.month"),
            hint: t("travel.monthHint"),
          },
          {
            value: "none",
            title: t("travel.none"),
            hint: t("travel.noneHint"),
          },
        ]}
        error={errors.by ? t("errors.travel.by") : undefined}
      />
      {form.by === "day" || form.by === "month" ? (
        <NumberField
          label={t("travel.amount", {
            by: form.by === "day" ? "day" : "other",
          })}
          value={form.amount}
          onChange={(value) => set("amount", value)}
          error={errors.amount ? t("errors.travel.amount") : undefined}
        />
      ) : null}
      {form.by === "day" ? (
        <NumberField
          label={t("travel.most")}
          hint={t("travel.mostHint")}
          value={form.most}
          onChange={(value) => set("most", value)}
          error={errors.most ? t("errors.travel.most") : undefined}
        />
      ) : null}
    </PartForm>
  );
}

export function LeaveForm({
  kept,
  month,
  id,
  save,
}: FormProps<LeaveFields> & { kept: PayTerms["leave"]; month: string }) {
  const t = useTranslations("app.payslipDetails");
  const part = usePart(
    leaveForm(kept, month),
    (form) => parseLeave(form, month),
    save,
  );
  const { form, errors, set } = part;
  return (
    <PartForm id={id} part={part}>
      <TextField
        type="date"
        label={t("leave.on")}
        hint={t("leave.onHint")}
        dir="ltr"
        className={ltrInputClass}
        value={form.on}
        onChange={(event) => set("on", event.target.value)}
        error={errors.on ? t("errors.leave.on") : undefined}
      />
      <NumberField
        label={t("leave.vacation")}
        hint={t.rich("leave.vacationHint", { ltr })}
        // iPhone's decimal keypad has no minus.
        inputMode="text"
        value={form.vacation}
        onChange={(value) => set("vacation", value)}
        error={errors.vacation ? t("errors.leave.vacation") : undefined}
      />
      <NumberField
        label={t("leave.sick")}
        value={form.sick}
        onChange={(value) => set("sick", value)}
        error={errors.sick ? t("errors.leave.sick") : undefined}
      />
      <NumberField
        label={t("leave.aYear")}
        hint={t("leave.aYearHint")}
        value={form.aYear}
        onChange={(value) => set("aYear", value)}
        error={errors.aYear ? t("errors.leave.aYear") : undefined}
      />
    </PartForm>
  );
}
