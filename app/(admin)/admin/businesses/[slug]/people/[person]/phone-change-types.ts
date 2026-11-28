import type {
  PhoneChangeErrors,
  PhoneChangeFailure,
} from "@domain/phone-change";

/**
 * What the console's form for a new sign-in number answers (closing the
 * pilot, PR 23): nothing yet; the number changed, with the one it replaced
 * for the way back; a field refused; or why the change didn't go through.
 */
export type PhoneChangeState = {
  done?: {
    /** The new number, E.164 with the +. */
    phone: string;
    /** The one it replaced, E.164 with the +; null for a person who had none. */
    previous: string | null;
  };
  errors?: PhoneChangeErrors;
  failure?: PhoneChangeFailure;
};

/** Who the page was drawn for, as it binds the action. */
export type PhoneChangeTarget = { businessId: string; personId: string };
