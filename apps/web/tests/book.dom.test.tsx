import { MIN_FILL_MS } from "@bubblychinese/contracts/constants";
import { TRIAL_CENTS } from "@bubblychinese/contracts/offers";
import type { Introduction } from "@bubblychinese/contracts";
import { FORM_CHECK_FIELD } from "@bubblychinese/ui";
import { render, screen, waitFor, within } from "@solidjs/testing-library";
import axe from "axe-core";
import { flush } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BookingForm } from "../src/components/BookingForm";
import { ManageBooking } from "../src/components/ManageBooking";
import {
  at,
  BOOK,
  booking,
  calendar,
  CANCEL,
  chooseTime,
  HOUR,
  json,
  later,
  lost,
  MINUTE,
  MOVE,
  MOVE_TIMES,
  NOW,
  OTHER,
  pick,
  press,
  requests,
  routes,
  sentTo,
  SHOW,
  status,
  TERMS,
  TIMES,
  TOKEN,
  TUESDAY,
  type,
  useVisits,
} from "./visits";

useVisits();
const LINK = "https://bubblychinese.academy/booking#" + TOKEN;
const violations = async (container: Element) => {
  const { violations: found } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return found.map(({ id }) => id);
};

/* Booking */

const readFilledMs = (body: unknown): number | undefined => {
  if (typeof body !== "object" || body === null || !("form" in body)) return undefined;
  const { form } = body;
  if (typeof form !== "object" || form === null || !("filledMs" in form)) return undefined;
  return typeof form.filledMs === "number" ? form.filledMs : undefined;
};
const withoutForm = (body: unknown): Record<string, unknown> => {
  if (typeof body !== "object" || body === null) return {};
  return Object.fromEntries(Object.entries(body).filter(([key]) => key !== "form"));
};
const booked = vi.fn<(token: string) => void>();
beforeEach(() => {
  booked.mockClear();
  routes.set(BOOK, json({ link: LINK, startsAt: TUESDAY, state: "booked" }));
});
function show(kind: Introduction = "call") {
  return render(() => <BookingForm kind={kind} onBooked={booked} />);
}
async function fill() {
  await chooseTime();
  type("Your name", " Lena Koch ");
  type("Email", "lena@example.test");
  type(/^What would you like/u, "Order food\n");
}
const submit = (kind: Introduction = "call") =>
  press(kind === "call" ? "Book free call" : "Book trial lesson");
const problem = async (text: string | RegExp) => {
  await waitFor(() => {
    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });
};

test("times before five in the morning stand under Night", async () => {
  // 01:00 to 02:00 and 05:00 to 06:00 in Berlin.
  calendar.free = [
    { from: at("2027-01-12T00:00Z"), to: at("2027-01-12T01:00Z") },
    { from: at("2027-01-12T04:00Z"), to: at("2027-01-12T05:00Z") },
  ];
  const { container } = show();
  await screen.findByRole("radio", { name: "01:00" });
  const parts = [...container.querySelectorAll(".bc-picker__part")].map((part) => [
    part.querySelector("p")?.textContent,
    part.querySelector("label, .bc-picker__option")?.textContent,
  ]);
  expect(parts).toEqual([
    ["Night", "01:00"],
    ["Morning", "05:00"],
  ]);
});

test("everything is said before a call is booked", async () => {
  const { container } = show();
  await screen.findByRole("button", { name: "Change timezone" });
  expect(container).toHaveTextContent("until 24 hours before the start");
  await chooseTime();
  const chosen = container.querySelector(".bc-booking__chosen");
  expect(chosen).toHaveTextContent("Tuesday 12 January 2027, 10:00–10:30");
  expect(chosen).toHaveTextContent("Berlin time");
  expect(chosen).toHaveTextContent("30 minutes");
  expect(chosen).toHaveTextContent("Free");
  expect(chosen).toHaveTextContent("until Monday 11 January 2027, 10:00");
  expect(await violations(container)).toEqual([]);
  const { search } = sentTo(TIMES)[0] ?? { search: "" };
  expect(new URLSearchParams(search).get("kind")).toBe("call");
});

test("the calendar ends where nothing can be booked yet", async () => {
  routes.set(TERMS, json({ lastStart: at("2027-01-31T12:00Z"), cutoffHours: 24 }));
  show();
  expect(await screen.findByRole("button", { name: "Next month" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("a time within the window says that nothing is free any more", async () => {
  routes.set(TERMS, json({ lastStart: NOW + 56 * 24 * HOUR, cutoffHours: 336 }));
  const { container } = show("trial");
  await chooseTime();
  const chosen = container.querySelector(".bc-booking__chosen");
  expect(chosen).toHaveTextContent("too soon to move or cancel it for free");
  expect(chosen).toHaveTextContent("still has to be paid");
});

test("booking sends what was chosen once and passes on the private link", async () => {
  const { container } = show();
  await fill();
  const trap = container.querySelector<HTMLInputElement>(`input[name="${FORM_CHECK_FIELD}"]`);
  expect(trap).not.toBeNull();
  expect(trap).toHaveAttribute("tabindex", "-1");
  expect(trap).toHaveAttribute("autocomplete", "off");
  expect(trap?.closest(".bc-honeypot")).toHaveAttribute("aria-hidden", "true");
  await submit();
  await later(MIN_FILL_MS);
  await waitFor(() => {
    expect(booked).toHaveBeenCalledExactlyOnceWith(TOKEN);
  });
  expect(sentTo(BOOK).map(({ body }) => body)).toMatchObject([
    {
      kind: "call",
      name: "Lena Koch",
      email: "lena@example.test",
      goals: "Order food",
      timezone: "Europe/Berlin",
      startsAt: TUESDAY,
      form: { website: "" },
    },
  ]);
  expect(readFilledMs(sentTo(BOOK)[0]?.body)).toBeGreaterThanOrEqual(MIN_FILL_MS);
});

test("fast booking waits for the minimum fill time and cancels cleanly on unmount", async () => {
  const view = show();
  await fill();
  await submit();
  expect(sentTo(BOOK)).toHaveLength(0);
  view.unmount();
  await later(MIN_FILL_MS + 100);
  expect(sentTo(BOOK)).toHaveLength(0);
});

test("a trial needs a payment method and says what it costs", async () => {
  const { container } = show("trial");
  await fill();
  const chosen = container.querySelector(".bc-booking__chosen");
  expect(chosen).toHaveTextContent("50 minutes");
  expect(chosen).toHaveTextContent("$" + TRIAL_CENTS / 100 + " USD");
  expect(container).toHaveTextContent("Ines sends you the payment details");
  expect(screen.getAllByRole("radio", { checked: false }).map(({ id }) => id)).toContain(
    "visit-method-wise",
  );
  await submit("trial");
  await problem("Choose how you would like to pay.");
  expect(screen.getByLabelText("Wise")).toHaveFocus();
  expect(await violations(container)).toEqual([]);
  expect(sentTo(BOOK)).toEqual([]);
  await pick("Taiwanese bank transfer");
  await submit("trial");
  await later(MIN_FILL_MS);
  await waitFor(() => {
    expect(sentTo(BOOK)[0]?.body).toMatchObject({ kind: "trial", method: "bank" });
  });
});

test("missing details are named where they belong, and the first gets the focus", async () => {
  const { container } = show();
  await screen.findByRole("radio", { name: "Tuesday 12 January 2027" });
  await submit();
  expect(screen.getAllByRole("alert").map(({ textContent }) => textContent)).toEqual([
    "Enter your name.",
    "Enter your email address, such as name@example.com.",
    "Choose a day and a time first.",
  ]);
  expect(screen.getByLabelText("Your name")).toHaveFocus();
  expect(screen.getByLabelText("Email")).toHaveAccessibleDescription(/Enter your email/u);
  expect(await violations(container)).toEqual([]);
  type("Your name", "Lena");
  // A browser would let this pass.
  type("Email", "lena@example");
  await submit();
  expect(screen.getByLabelText("Email")).toHaveFocus();
  expect(sentTo(BOOK)).toEqual([]);
});

test("after a refusal the text stays, the times are fresh, and there is a way to Ines", async () => {
  show();
  await fill();
  routes.set(BOOK, status(409));
  const asked = sentTo(TIMES).length;
  await submit();
  await later(MIN_FILL_MS);
  await problem(/can’t be booked online/u);
  const alert = screen.getByRole("alert");
  // An earlier answer may have been lost, so this can't tell whether something is booked.
  expect(alert).not.toHaveTextContent(/nothing is booked|already|address/u);
  expect(alert).toHaveTextContent(
    "If you booked before, look for Google’s invitation in your email.",
  );
  expect(alert.querySelector("a")).toHaveAttribute("href", "https://instagram.com/bubbly.chinese");
  expect(sentTo(TIMES).length).toBeGreaterThan(asked);
  expect(screen.getByLabelText("Your name")).toHaveValue(" Lena Koch ");
  expect(screen.getByLabelText("Email")).toHaveValue("lena@example.test");
  expect(screen.getByLabelText(/^What would you like/u)).toHaveValue("Order food\n");
  // Another try is another request.
  await submit();
  await waitFor(() => {
    expect(sentTo(BOOK)).toHaveLength(2);
  });
  expect(sentTo(BOOK)[1]?.key).not.toBe(sentTo(BOOK)[0]?.key);
  expect(booked).not.toHaveBeenCalled();
});

test("a time that is gone by now is named and no longer offered", async () => {
  show();
  await fill();
  routes.set(BOOK, () => {
    calendar.free = [{ from: TUESDAY + 30 * MINUTE, to: TUESDAY + HOUR }];
    return new Response(null, { status: 409 });
  });
  await submit();
  await later(MIN_FILL_MS);
  await problem("Tuesday 12 January 2027, 10:00 is no longer available");
  // It may be this visitor's own booking, whose answer was lost.
  await problem("If you booked before, look for Google’s invitation in your email.");
  expect(screen.queryByRole("radio", { name: "10:00" })).toBeNull();
  await pick("10:30");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a booking that Google refuses stays on the form like any refusal", async () => {
  show();
  await fill();
  routes.set(BOOK, json({ link: LINK, startsAt: TUESDAY, state: "failed" }));
  await submit();
  await later(MIN_FILL_MS);
  await problem(/can’t be booked online/u);
  expect(booked).not.toHaveBeenCalled();
});

test("without an answer, only the same request can be sent again", async () => {
  const { container } = show();
  await fill();
  routes.set(BOOK, lost);
  // Enter in a field, which is about to be locked.
  screen.getByLabelText("Your name").focus();
  await submit();
  await later(MIN_FILL_MS);
  await problem("we can’t tell whether your call on Tuesday 12 January 2027, 10:00 is booked");
  expect(screen.getByLabelText("Your name")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Change timezone" })).toBeDisabled();
  expect(screen.getByRole("radio", { name: "10:30" })).toBeDisabled();
  const again = screen.getByRole("button", { name: "Try again" });
  expect(again).toHaveFocus();
  expect(await violations(container)).toEqual([]);
  // Too many tries don't say what became of the first one.
  routes.set(BOOK, status(429));
  await press("Try again");
  await problem("we can’t tell");
  expect(screen.getByLabelText("Your name")).toBeDisabled();
  routes.set(BOOK, json({ link: LINK, startsAt: TUESDAY, state: "holding" }));
  await press("Try again");
  await waitFor(() => {
    expect(booked).toHaveBeenCalledWith(TOKEN);
  });
  const sent = sentTo(BOOK);
  expect(sent).toHaveLength(3);
  expect(new Set(sent.map(({ key }) => key)).size).toBe(1);
  expect(withoutForm(sent[2]?.body)).toEqual(withoutForm(sent[0]?.body));
});

test("a refusal after a lost answer opens the form again", async () => {
  show();
  await fill();
  routes.set(BOOK, lost);
  await submit();
  await later(MIN_FILL_MS);
  await problem("we can’t tell");
  routes.set(BOOK, status(409));
  await press("Try again");
  await problem(/can’t be booked online/u);
  expect(screen.getByLabelText("Your name")).toBeEnabled();
  expect(screen.getByLabelText("Your name")).toHaveValue(" Lena Koch ");
});

test("hidden characters in an address are found before it is sent", async () => {
  show();
  await fill();
  type("Email", "le\u200Bna@example.test");
  await submit();
  await problem("Enter your email address");
  expect(sentTo(BOOK)).toEqual([]);
  expect(screen.getByLabelText("Your name")).toHaveAttribute("maxlength", "80");
});

test("wrong details and too many tries are explained, and a change is a new request", async () => {
  show();
  await fill();
  routes.set(BOOK, status(400));
  await submit();
  await later(MIN_FILL_MS);
  await problem("Check your name, email address");
  expect(within(screen.getByRole("alert")).getByRole("link")).toHaveAttribute(
    "href",
    "https://instagram.com/bubbly.chinese",
  );
  routes.set(BOOK, status(429));
  type("Email", "bo@example.test");
  await submit();
  // Ten minutes or a day.
  await problem("Try again later, or write to Ines on Instagram.");
  expect(sentTo(BOOK)[1]?.key).not.toBe(sentTo(BOOK)[0]?.key);
});

test("while nothing can be booked, the page says so and can try again", async () => {
  routes.set(TERMS, status(503));
  show();
  expect(await screen.findByText(/can’t show free times/u)).toBeVisible();
  expect(screen.getByRole("link")).toHaveAttribute("href", "https://instagram.com/bubbly.chinese");
  routes.set(TERMS, json({ lastStart: NOW + 56 * 24 * HOUR, cutoffHours: 24 }));
  await press("Try again");
  expect(await screen.findByRole("button", { name: "Change timezone" })).toBeVisible();
});

test("nobody is sent to a sign-in page", async () => {
  routes.set(TERMS, status(403));
  show();
  expect(await screen.findByText(/can’t show free times/u)).toBeVisible();
});

/* The private link */

const open = (hash = TOKEN) => {
  window.history.replaceState(null, "", "/booking" + (hash === "" ? "" : "#" + hash));
  return render(() => (
    <main id="main-content" tabindex={-1}>
      <ManageBooking />
    </main>
  ));
};
const goTo = (hash: string) => {
  window.history.replaceState(null, "", "/booking#" + hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  flush();
};
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

test("the link shows the booking and changes nothing by itself", async () => {
  routes.set(SHOW, json(booking({ kind: "trial" })));
  const { container } = open();
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  expect(container).toHaveTextContent("Tuesday 12 January 2027, 10:00–10:50");
  expect(container).toHaveTextContent("Berlin time");
  expect(container).toHaveTextContent("Trial lesson");
  expect(container).toHaveTextContent("$20 USD");
  expect(container).toHaveTextContent("Ines sends you the payment details");
  expect(container).toHaveTextContent(/Google sends you an invitation/u);
  expect(container).toHaveTextContent(/link is also in it/u);
  expect(await violations(container)).toEqual([]);
  expect(new Set(requests.map(({ route }) => route))).toEqual(new Set([SHOW, TERMS]));
  expect(sentTo(SHOW)[0]?.body).toEqual({ token: TOKEN });
  // The token stays in the address and goes into no other one.
  expect(window.location.hash).toBe("#" + TOKEN);
  expect(requests.map(({ search }) => search).join("")).not.toContain(TOKEN);
});

test("the private link can be copied", async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  open();
  const field = await screen.findByLabelText("Your private link");
  const link = window.location.origin + "/booking#" + TOKEN;
  expect(field).toHaveValue(link);
  await press("Copy link");
  expect(writeText).toHaveBeenCalledWith(link);
  expect(await screen.findByText("Copied.")).toBeVisible();
});

test("a booking being confirmed is followed until it is", async () => {
  routes.set(SHOW, json(booking({ state: "holding" })));
  open();
  expect(await screen.findByText(/^Being confirmed/u)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  routes.set(SHOW, json(booking()));
  await later(10_000);
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
});

test("a booking that failed says so and leads back", async () => {
  routes.set(SHOW, json(booking({ state: "failed" })));
  const { container } = open();
  expect(await screen.findByText(/couldn’t be confirmed/u)).toBeVisible();
  expect(screen.getByRole("link", { name: "Choose another time" })).toHaveAttribute(
    "href",
    "/book/call",
  );
  expect(container).not.toHaveTextContent("invitation");
});

test("a link that opens nothing gets a calm answer and a way to Ines", async () => {
  routes.set(SHOW, status(404));
  open();
  expect(await screen.findByText(/doesn’t open a booking/u)).toBeVisible();
  expect(document.body).toHaveFocus();
  expect(screen.getByRole("link")).toHaveAttribute("href", "https://instagram.com/bubbly.chinese");
});

test("without a link nothing is asked", async () => {
  open("");
  expect(await screen.findByText(/doesn’t open a booking/u)).toBeVisible();
  expect(requests).toEqual([]);
});

test("a booking that doesn't load can be tried again", async () => {
  routes.set(SHOW, status(503));
  open();
  expect(await screen.findByText(/can’t show your booking/u)).toBeVisible();
  routes.set(SHOW, json(booking()));
  await press("Try again");
  expect(await screen.findByText(/^Booked/u)).toBeVisible();
});

test("another link in the same tab shows the other booking", async () => {
  open();
  await screen.findByText(/^Booked/u);
  await press("Cancel");
  routes.set(SHOW, json(booking({ startsAt: at("2027-01-14T09:00Z") })));
  goTo(OTHER);
  expect(await screen.findByText(/^Booked: Thursday 14 January/u)).toBeVisible();
  expect(screen.queryByRole("heading", { name: /Cancel this/u })).toBeNull();
  expect(sentTo(SHOW).at(-1)?.body).toEqual({ token: OTHER });
  expect(screen.getByLabelText("Your private link")).toHaveValue(
    window.location.origin + "/booking#" + OTHER,
  );
});

test("the link to the main content doesn't lose the booking", async () => {
  open();
  await screen.findByText(/^Booked/u);
  const asked = sentTo(SHOW).length;
  goTo("main-content");
  expect(window.location.hash).toBe("#" + TOKEN);
  expect(screen.getByText(/^Booked/u)).toBeVisible();
  expect(sentTo(SHOW)).toHaveLength(asked);
});

test("moving offers its own free times and shows the new one", async () => {
  const { container } = open();
  await press("Move");
  expect(screen.getByRole("heading", { name: "Choose a new time" })).toHaveFocus();
  await screen.findByRole("radio", { name: "Tuesday 12 January 2027" });
  expect(await violations(container)).toEqual([]);
  expect(sentTo(MOVE_TIMES)[0]?.body).toMatchObject({ token: TOKEN });
  expect(sentTo(MOVE_TIMES)[0]?.search).toBe("");
  await chooseTime("10:30");
  // It has the present time already.
  expect(screen.queryByRole("radio", { name: "10:00" })).toBeNull();
  routes.set(MOVE, lost);
  await press("Move call");
  await problem("can’t tell");
  const moved = booking({ startsAt: TUESDAY + 30 * MINUTE });
  routes.set(MOVE, json(moved));
  routes.set(SHOW, json(moved));
  await press("Move call");
  const notice = await screen.findByText(/^Moved to Tuesday 12 January 2027, 10:30–11:00/u);
  await waitFor(() => {
    expect(notice.parentElement).toHaveFocus();
  });
  const sent = sentTo(MOVE);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]?.body).toEqual({ token: TOKEN, startsAt: TUESDAY + 30 * MINUTE });
});

test("a move that isn't confirmed yet shows both times", async () => {
  const { container } = open();
  await press("Move");
  await chooseTime("10:30");
  const waiting = booking({ changing: "move" });
  routes.set(MOVE, json(waiting));
  routes.set(SHOW, json(waiting));
  await press("Move call");
  expect(await screen.findByText(/being confirmed: .*10:30–11:00/u)).toBeVisible();
  expect(container).toHaveTextContent("10:00–10:30");
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  // Google refuses it in the end.
  routes.set(SHOW, json(booking()));
  await later(10_000);
  expect(await screen.findByText(/^We couldn’t move it to .*It stays on .*10:00/u)).toBeVisible();
});

test("a move that isn't possible shows fresh times", async () => {
  open();
  await press("Move");
  await chooseTime("10:30");
  routes.set(MOVE, () => {
    calendar.free = [{ from: TUESDAY + 45 * MINUTE, to: TUESDAY + HOUR }];
    return new Response(null, { status: 409 });
  });
  await press("Move call");
  await problem("10:30 is no longer available");
  await press("Keep this time");
  expect(screen.getByRole("button", { name: "Move" })).toHaveFocus();
});

test("too many moves lead to Ines", async () => {
  open();
  await press("Move");
  await chooseTime("10:30");
  routes.set(MOVE, status(429));
  await press("Move call");
  await problem("Try again later, or write to Ines on Instagram.");
  expect(within(screen.getByRole("alert")).getByRole("link")).toHaveAttribute(
    "href",
    "https://instagram.com/bubbly.chinese",
  );
});

test("after the deadline there is no move, but Ines", async () => {
  routes.set(SHOW, json(booking({ startsAt: NOW + 5 * HOUR })));
  open();
  expect(await screen.findByText(/Moving it yourself was possible until/u)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Move" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
});

test("cancelling in time asks once and ends the booking", async () => {
  const { container } = open();
  await press("Cancel");
  expect(screen.getByRole("heading", { name: "Cancel this call?" })).toHaveFocus();
  expect(await violations(container)).toEqual([]);
  expect(sentTo(CANCEL)).toEqual([]);
  routes.set(CANCEL, json(booking({ changing: "cancel" })));
  routes.set(SHOW, status(404));
  await press("Cancel call");
  const notice = await screen.findByText(/^Your call on Tuesday 12 January 2027, 10:00 is/u);
  await waitFor(() => {
    expect(notice.closest("[tabindex]")).toHaveFocus();
  });
  expect(sentTo(CANCEL)[0]?.body).toEqual({ token: TOKEN, acceptLate: false });
  expect(screen.getByRole("link", { name: "Book another time" })).toHaveAttribute(
    "href",
    "/book/call",
  );
  // The link has ended, but this page keeps saying what happened.
  window.dispatchEvent(new Event("focus"));
  await later(20_000);
  expect(screen.getByText(/is cancelled/u)).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

test("a late cancellation says what it costs before and after", async () => {
  const startsAt = NOW + 5 * HOUR;
  const late = booking({ kind: "trial", startsAt });
  routes.set(SHOW, json(late));
  open();
  await press("Cancel");
  expect(screen.getByRole("heading", { name: "Cancel late?" })).toBeVisible();
  expect(screen.getByText(/still has to be paid/u)).toBeVisible();
  // The harmless one comes first, where a hasty second press would land.
  const buttons = within(screen.getByRole("region", { name: "Cancel late?" })).getAllByRole(
    "button",
  );
  expect(buttons.map(({ textContent }) => textContent)).toEqual([
    "Keep trial lesson",
    "Cancel anyway",
  ]);
  routes.set(CANCEL, json({ ...late, state: "cancelled", usedUp: true }));
  await press("Cancel anyway");
  expect(await screen.findByText(/is cancelled/u)).toHaveTextContent("still has to be paid");
  expect(sentTo(CANCEL)[0]?.body).toEqual({ token: TOKEN, acceptLate: true });
  expect(screen.queryByRole("link", { name: "Book another time" })).toBeNull();
});

test("whether a cancellation was free is what the API says, not this device's clock", async () => {
  const startsAt = NOW + 24 * HOUR + MINUTE;
  routes.set(SHOW, json(booking({ startsAt })));
  open();
  await press("Cancel");
  // The answer arrives after the deadline, although the request came in time.
  routes.set(CANCEL, () => {
    vi.setSystemTime(NOW + 2 * MINUTE);
    return Response.json(booking({ startsAt, state: "cancelled" }));
  });
  await press("Cancel call");
  expect(await screen.findByText(/is cancelled/u)).toHaveTextContent("You can book another one");
  expect(screen.getByRole("link", { name: "Book another time" })).toBeVisible();
});

test("a late cancellation isn't called free by a clock that is slow", async () => {
  open();
  await press("Cancel");
  routes.set(CANCEL, status(409));
  await press("Cancel call");
  routes.set(CANCEL, json(booking({ state: "cancelled", usedUp: true })));
  await press("Cancel anyway");
  expect(await screen.findByText(/is cancelled/u)).toHaveTextContent("your free call is used up");
  expect(screen.queryByRole("link", { name: "Book another time" })).toBeNull();
});

test("if the deadline passes in between, cancelling asks again", async () => {
  open();
  await press("Cancel");
  routes.set(CANCEL, status(409));
  await press("Cancel call");
  expect(await screen.findByRole("heading", { name: "Cancel late?" })).toHaveFocus();
  expect(sentTo(CANCEL)).toHaveLength(1);
});

test("a cancelled trial that was paid leads to Ines", async () => {
  const paid = booking({ kind: "trial", payment: "paid" });
  routes.set(SHOW, json(paid));
  const { container } = open();
  await screen.findByText(/^Booked/u);
  expect(container).toHaveTextContent("Paid");
  await press("Cancel");
  routes.set(CANCEL, json({ ...paid, state: "cancelled" }));
  await press("Cancel trial lesson");
  expect(await screen.findByText(/is cancelled/u)).toHaveTextContent("Ines will get in touch");
});

test("a booking that ended elsewhere takes its open form along", async () => {
  open();
  await press("Move");
  await chooseTime("10:30");
  routes.set(MOVE, status(404));
  routes.set(SHOW, status(404));
  await press("Move call");
  const notice = await screen.findByText(/doesn’t open a booking/u);
  await waitFor(() => {
    expect(notice.closest("[tabindex]")).toHaveFocus();
  });
});
