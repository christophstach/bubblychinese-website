import { untrack } from "solid-js";

// A date or a time that the page keeps while it is typed.
interface TimeInputProps {
  id: string;
  label: string;
  type: "time" | "date";
  // Filled in at first. Afterwards, only the person changes the field.
  value: string;
  onInput: (value: string) => void;
}

export function TimeInput(props: TimeInputProps) {
  // Between two keys a date can be impossible, and the browser reports it as empty. Writing that
  // back would clear the whole field.
  const first = untrack(() => props.value);
  return (
    <div class="bc-field">
      <label for={props.id} class="bc-field__label">
        {props.label}
      </label>
      <input
        id={props.id}
        type={props.type}
        defaultValue={first}
        class="bc-field__input"
        onInput={(event) => {
          props.onInput(event.currentTarget.value);
        }}
      />
    </div>
  );
}
