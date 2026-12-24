// A date or a time that the page keeps while it is typed.
interface TimeInputProps {
  id: string;
  label: string;
  type: "time" | "date";
  value: string;
  onInput: (value: string) => void;
}

export function TimeInput(props: TimeInputProps) {
  return (
    <div class="bc-field">
      <label for={props.id} class="bc-field__label">
        {props.label}
      </label>
      <input
        id={props.id}
        type={props.type}
        value={props.value}
        class="bc-field__input"
        onInput={(event) => {
          props.onInput(event.currentTarget.value);
        }}
      />
    </div>
  );
}
