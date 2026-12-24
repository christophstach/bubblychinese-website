import { METHOD_NAMES, PAYMENT_METHODS, type PaymentMethod } from "@bubblychinese/contracts/offers";
import { ChoiceField, TextField } from "@bubblychinese/portal-ui";

const METHODS = PAYMENT_METHODS.map((value) => ({ value, label: METHOD_NAMES[value] }));

interface ReceiptFieldsProps {
  // What is expected, if known.
  amountCents: number | null;
  method: PaymentMethod | null;
  // Today, as a date field needs it.
  day: string;
}
// What Ines writes down about money that arrived: amount, currency, method and receivedOn.
export function ReceiptFields(props: ReceiptFieldsProps) {
  return (
    <>
      <div class="bc-field-row bc-field-row--short">
        <TextField
          name="amount"
          label="Amount received"
          inputmode="decimal"
          autocomplete="off"
          value={props.amountCents === null ? "" : String(props.amountCents / 100)}
        />
        <TextField name="currency" label="Currency" autocomplete="off" value="USD" />
      </div>
      <ChoiceField
        name="method"
        legend="Paid with"
        options={METHODS}
        {...(props.method === null ? {} : { value: props.method })}
      />
      <TextField
        name="receivedOn"
        label="Received on"
        type="date"
        autocomplete="off"
        value={props.day}
      />
    </>
  );
}
