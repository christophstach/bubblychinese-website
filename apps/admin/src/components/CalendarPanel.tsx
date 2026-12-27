import type { CalendarStatus } from "@bubblychinese/contracts";
import {
  buttonClasses,
  ChoiceField,
  createTask,
  Notice,
  readForm,
  SubmitButton,
} from "@bubblychinese/ui";
import { createCached, failureMessage } from "@bubblychinese/portal";
import { Unavailable } from "@bubblychinese/ui/portal";
import { go, takeArrival } from "@bubblychinese/portal/navigation";
import { createSignal, onSettled, Show } from "solid-js";
import { adminClient } from "../client";

// What a trip to Google can bring back.
function arrivalMessage(code: string): string {
  switch (code) {
    case "calendar_cancelled":
      return "Connecting was cancelled. Nothing has changed.";
    case "calendar_scopes":
      return "Google didn’t give all the access that lessons need. Try again and tick every box on Google’s page.";
    case "calendar_in_use":
      return "Lessons are coming up in the connected calendar. Reconnect with the same Google account.";
    default:
      return "Connecting to Google didn’t finish. Please try again.";
  }
}

interface DetailsProps {
  status: CalendarStatus;
  busy: boolean;
  connect: () => void;
  choose: (event: SubmitEvent & { currentTarget: HTMLFormElement }) => void;
}

function Details(props: DetailsProps) {
  const ConnectButton = (button: { label: string; main: boolean }) => (
    <button
      id="calendar-connect"
      type="button"
      class={button.main ? buttonClasses({ size: "md", class: "bc-btn--full" }) : "bc-text-button"}
      aria-disabled={props.busy ? "true" : undefined}
      onClick={() => {
        props.connect();
      }}
    >
      {button.label}
    </button>
  );
  return (
    <>
      <Show when={props.status.state === "none"}>
        <p>
          Connect the Google Calendar that holds your appointments. Lessons go into it, and students
          can’t book over anything else in it. Nobody can book until it’s connected.
        </p>
        <ConnectButton label="Connect Google Calendar" main />
      </Show>
      <Show when={props.status.state === "disconnected"}>
        <Notice tone="problem">
          The connection has ended, so nobody can book. Reconnect with {props.status.account}.
        </Notice>
        <ConnectButton label="Reconnect" main />
      </Show>
      <Show when={props.status.state === "connected"}>
        <p>Connected with {props.status.account}.</p>
        <Show
          when={props.status.calendarName}
          fallback={<p>Nobody can book until you choose a calendar.</p>}
        >
          {(name) => (
            <p>
              Lessons go into <strong>{name()}</strong>.
            </p>
          )}
        </Show>
        <Show
          when={props.status.calendars}
          fallback={
            <p>Google isn’t answering, so your calendars can’t be listed. Try again later.</p>
          }
        >
          {(calendars) => (
            <form
              method="post"
              novalidate
              onSubmit={(event) => {
                props.choose(event);
              }}
              class="bc-portal-form__fields"
            >
              <ChoiceField
                name="calendarId"
                legend="Calendar for lessons"
                options={calendars().map(({ id, name }) => ({ value: id, label: name }))}
                {...(props.status.calendarId === null ? {} : { value: props.status.calendarId })}
              />
              <SubmitButton id="calendar-save" busy={props.busy && "One moment…"}>
                Use this calendar
              </SubmitButton>
            </form>
          )}
        </Show>
        <ConnectButton label="Reconnect" main={false} />
      </Show>
    </>
  );
}

export function CalendarPanel() {
  const calendar = createCached(["calendar"], adminClient.calendar);
  const [notice, setNotice] = createSignal<{ tone: "problem" | "success"; text: string }>();
  const { busy, run } = createTask();
  const fail = (text: string) => {
    setNotice({ tone: "problem", text });
  };
  onSettled(() => {
    const { error } = takeArrival();
    if (error !== null) fail(arrivalMessage(error));
  });
  const connect = () =>
    run(async () => {
      setNotice(undefined);
      const result = await adminClient.connectCalendar();
      if (result.ok) go(result.value);
      else fail(failureMessage(result.failure));
    });
  const choose = (event: SubmitEvent & { currentTarget: HTMLFormElement }) => {
    const calendarId = readForm(event)("calendarId");
    void run(async () => {
      setNotice(undefined);
      if (calendarId === "") {
        fail("Choose a calendar first.");
        return;
      }
      const result = await adminClient.chooseCalendar(calendarId);
      if (result.ok) setNotice({ tone: "success", text: "Saved." });
      else
        fail(
          failureMessage(result.failure, {
            Conflict:
              "You can’t change the calendar while lessons are coming up. It stays as it was.",
          }),
        );
      await calendar.refresh();
    });
  };
  return (
    <section class="bc-portal-section" aria-labelledby="calendar-title">
      <h2 id="calendar-title">Google Calendar</h2>
      <Show when={notice()}>
        {(message) => <Notice tone={message().tone}>{message().text}</Notice>}
      </Show>
      <Show
        keyed
        when={calendar.value()}
        fallback={<Unavailable status={calendar.status()} retry={calendar.refresh} />}
      >
        {(status) => (
          <Details status={status} busy={busy()} connect={() => void connect()} choose={choose} />
        )}
      </Show>
    </section>
  );
}
