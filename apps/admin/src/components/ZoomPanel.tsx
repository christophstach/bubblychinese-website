import type { ZoomLinkProblem, ZoomRooms, ZoomStatus } from "@bubblychinese/contracts";
import { createCached, failureMessage } from "@bubblychinese/portal";
import {
  buttonClasses,
  ChoiceField,
  createTask,
  Notice,
  readForm,
  SubmitButton,
  TextField,
} from "@bubblychinese/ui";
import { Unavailable } from "@bubblychinese/ui/portal";
import { createSignal, flush, onSettled, Show, type ParentProps } from "solid-js";
import { adminClient } from "../client";

type FormEvent = SubmitEvent & { currentTarget: HTMLFormElement };

const PROBLEMS: Record<ZoomLinkProblem, string> = {
  credentials:
    "Zoom refused these values. Check all three, and that the app is activated in the Zoom App Marketplace.",
  "create-permission":
    "The app in Zoom can’t create meetings. Add the scope meeting:write:meeting:admin to it, then try again.",
  "delete-permission":
    "The app in Zoom can’t delete meetings. Add the scope meeting:delete:meeting:admin to it, then try again. If a test room is left in your Zoom account, delete it there.",
  passcode:
    "Your Zoom links leave out the passcode. In Zoom, open Settings, Meeting, Security and turn on “Embed passcode in invite link for one-click join”. Then try again.",
  room: "Zoom didn’t accept the test room. Try again later.",
};

const ROOMS: { value: ZoomRooms; label: string; detail: string }[] = [
  {
    value: "shared",
    label: "One shared link",
    detail: "Every booking gets the Zoom link from your booking rules.",
  },
  {
    value: "own",
    label: "Own room for each booking",
    detail: "Each booking gets its own link. A weekly series shares one room.",
  },
];

interface ConfirmProps {
  id: string;
  title: string;
  confirm: string;
  busy: boolean;
  // Without it, the button submits the form around it.
  accept?: () => void;
  cancel: () => void;
}
function Confirm(props: ParentProps<ConfirmProps>) {
  let element: HTMLFieldSetElement | undefined;
  onSettled(() => {
    element?.focus();
  });
  return (
    <fieldset
      tabindex={-1}
      class="bc-confirm"
      ref={(own) => {
        element = own;
      }}
    >
      <legend class="bc-confirm__title">{props.title}</legend>
      {props.children}
      <div class="bc-portal-actions">
        <button
          id={props.id + "-cancel"}
          type="button"
          class={buttonClasses({ variant: "secondary", size: "md" })}
          aria-disabled={props.busy ? "true" : undefined}
          onClick={() => {
            if (!props.busy) props.cancel();
          }}
        >
          Go back
        </button>
        <button
          id={props.id + "-confirm"}
          type={props.accept ? "button" : "submit"}
          class={buttonClasses({ size: "md" })}
          aria-disabled={props.busy ? "true" : undefined}
          onClick={() => props.accept?.()}
        >
          {props.busy ? "One moment…" : props.confirm}
        </button>
      </div>
    </fieldset>
  );
}

function LinkForm(props: { busy: boolean; link: (event: FormEvent) => void }) {
  return (
    <form
      method="post"
      novalidate
      onSubmit={(event) => {
        props.link(event);
      }}
      class="bc-portal-form__fields"
    >
      <TextField id="zoom-account" name="accountId" label="Account ID" autocomplete="off" />
      <TextField id="zoom-client" name="clientId" label="Client ID" autocomplete="off" />
      <TextField
        id="zoom-secret"
        name="clientSecret"
        type="password"
        label="Client secret"
        autocomplete="off"
        hint="All three are under App credentials of your app in the Zoom App Marketplace."
      />
      <SubmitButton id="zoom-link" busy={props.busy && "Trying a test room…"}>
        Link Zoom
      </SubmitButton>
    </form>
  );
}

export function ZoomPanel() {
  const zoom = createCached(["zoom"], adminClient.zoom);
  const [notice, setNotice] = createSignal<{ tone: "problem" | "success"; text: string }>();
  const [asks, setAsks] = createSignal<"own" | "unlink">();
  const { busy, run } = createTask();
  let heading: HTMLHeadingElement | undefined;
  const fail = (text: string) => {
    setNotice({ tone: "problem", text });
  };
  // What was pressed is gone, so the focus moves to the top of the panel.
  const done = (status: ZoomStatus, text: string) => {
    zoom.put(status);
    setAsks(undefined);
    setNotice({ tone: "success", text });
    flush();
    heading?.focus();
  };
  const goBack = (id: string) => {
    setAsks(undefined);
    flush();
    document.getElementById(id)?.focus();
  };

  const link = (event: FormEvent) => {
    const field = readForm(event);
    const credentials = {
      accountId: field("accountId").trim(),
      clientId: field("clientId").trim(),
      clientSecret: field("clientSecret").trim(),
    };
    void run(async () => {
      setNotice(undefined);
      if (Object.values(credentials).includes("")) {
        fail("Enter all three values.");
        return;
      }
      const result = await adminClient.linkZoom(credentials);
      if (!result.ok)
        fail(
          failureMessage(result.failure, {
            Validation: PROBLEMS.credentials,
            TemporaryFailure: "Zoom isn’t answering. Nothing has changed. Try again later.",
          }),
        );
      else if (result.value.problem) fail(PROBLEMS[result.value.problem]);
      else done(result.value.zoom, "Zoom is linked.");
    });
  };
  const choose = (event: FormEvent, current: ZoomRooms) => {
    const rooms: ZoomRooms = readForm(event)("rooms") === "own" ? "own" : "shared";
    if (rooms === "own" && current !== "own" && asks() !== "own") {
      setNotice(undefined);
      setAsks("own");
      return;
    }
    void run(async () => {
      setNotice(undefined);
      const result = await adminClient.chooseRooms(rooms);
      if (result.ok)
        done(
          result.value,
          rooms === "own"
            ? "Saved. Bookings ahead get their own rooms within the next minutes."
            : "Saved. New bookings use the shared link.",
        );
      else {
        setAsks(undefined);
        fail(failureMessage(result.failure, { Conflict: "Link Zoom first. Nothing has changed." }));
        await zoom.refresh();
      }
    });
  };
  const unlink = () =>
    run(async () => {
      setNotice(undefined);
      const result = await adminClient.unlinkZoom();
      if (result.ok) done(result.value, "Zoom is unlinked. New bookings use the shared link.");
      else fail(failureMessage(result.failure));
    });

  const Linked = (props: { status: ZoomStatus }) => (
    <>
      <form
        method="post"
        novalidate
        onSubmit={(event) => {
          choose(event, props.status.rooms);
        }}
        class="bc-portal-form__fields"
      >
        <ChoiceField
          id="zoom-rooms"
          name="rooms"
          legend="Link for bookings"
          options={ROOMS}
          value={props.status.rooms}
          onChoose={() => {
            if (asks() === "own") setAsks(undefined);
          }}
        />
        <Show
          when={asks() === "own"}
          fallback={
            <SubmitButton id="zoom-rooms-save" busy={busy() && "One moment…"}>
              Use this kind of link
            </SubmitButton>
          }
        >
          <Confirm
            id="zoom-rooms"
            title="Give every booking its own room?"
            confirm="Use own rooms"
            busy={busy()}
            cancel={() => {
              goBack("zoom-rooms-save");
            }}
          >
            <p>
              Bookings ahead get a new link too. Google sends an updated invitation to everybody who
              has one.
            </p>
          </Confirm>
        </Show>
      </form>
      <Show
        when={asks() === "unlink"}
        fallback={
          <button
            id="zoom-unlink"
            type="button"
            class="bc-text-button"
            aria-disabled={busy() ? "true" : undefined}
            onClick={() => {
              if (busy()) return;
              setNotice(undefined);
              setAsks("unlink");
            }}
          >
            Unlink Zoom
          </button>
        }
      >
        <Confirm
          id="zoom-unlink"
          title="Unlink Zoom?"
          confirm="Unlink"
          busy={busy()}
          accept={() => void unlink()}
          cancel={() => {
            goBack("zoom-unlink");
          }}
        >
          <p>
            New bookings then use the shared link from your booking rules. Bookings with a room of
            their own keep it, and these rooms stay in your Zoom account until you delete them
            there.
          </p>
        </Confirm>
      </Show>
    </>
  );

  return (
    <section class="bc-portal-section" aria-labelledby="zoom-title">
      <h2
        id="zoom-title"
        tabindex={-1}
        ref={(own) => {
          heading = own;
        }}
      >
        Zoom
      </h2>
      <Show when={notice()}>
        {(message) => <Notice tone={message().tone}>{message().text}</Notice>}
      </Show>
      <Show
        when={zoom.value()}
        fallback={<Unavailable status={zoom.status()} retry={zoom.refresh} />}
      >
        {(status) => (
          <>
            <Show when={status().state === "none"}>
              <p>
                All bookings use the shared link from your booking rules. To give each booking its
                own room, link your Zoom account first.
              </p>
            </Show>
            <Show when={status().state === "disconnected"}>
              <Notice tone="problem">
                Zoom has refused the access to account {status().accountId}. Link it again.
                {status().rooms === "own" &&
                  " Until then, or until you choose the shared link, nobody can book."}
              </Notice>
            </Show>
            <Show when={status().state === "connected"}>
              <p>Linked with Zoom account {status().accountId}.</p>
            </Show>
            <Show when={status().state !== "connected"}>
              <LinkForm busy={busy()} link={link} />
            </Show>
            <Show when={status().state !== "none"}>
              <Linked status={status()} />
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
