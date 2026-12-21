import { fireEvent, render, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { BookingProvider } from "../src/components/Booking";
import { PricingGrid } from "../src/components/PricingGrid";
import { getCalendlyClassUrl, getCalendlyIntroUrl } from "../src/lib/env";

function renderBooking() {
  render(() => (
    <BookingProvider>
      <PricingGrid />
    </BookingProvider>
  ));

  // jsdom does not implement native modal dialogs.
  const dialog = screen.getByRole("dialog", { hidden: true });
  Object.assign(dialog, {
    showModal() {
      dialog.setAttribute("open", "");
    },
    close() {
      dialog.removeAttribute("open");
      dialog.dispatchEvent(new Event("close"));
    },
  });
  return dialog;
}

describe("Booking", () => {
  it("keeps direct links and only loads a calendar for an ordinary click", () => {
    const dialog = renderBooking();
    const intro = screen.getByRole("link", { name: "Book Free Call" });
    expect(intro).toHaveAttribute("href", getCalendlyIntroUrl());
    expect(dialog.querySelector("iframe")).toBeNull();

    expect(fireEvent.click(intro, { ctrlKey: true })).toBe(true);
    flush();
    expect(dialog.querySelector("iframe")).toBeNull();

    expect(fireEvent.click(intro)).toBe(false);
    flush();
    expect(dialog).toHaveAttribute("open");
    const calendar = screen.getByTitle("Calendly scheduling calendar");
    expect(calendar.getAttribute("src")).toContain(getCalendlyIntroUrl());
    expect(screen.getByRole("status")).toHaveTextContent("Loading available times");
    fireEvent.load(calendar);
    flush();
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Close booking" }));
    flush();
    expect(dialog).not.toHaveAttribute("open");
    expect(dialog.querySelector("iframe")).toBeNull();
  });

  it("opens the selected package and updates the calendar and fallback when switching sessions", () => {
    const dialog = renderBooking();
    fireEvent.click(screen.getByRole("link", { name: "Book 10 Classes" }));
    flush();
    const session = screen.getByRole("combobox", { name: "Session type" });
    expect(session).toHaveValue("pack-10");
    const frame = dialog.querySelector("iframe");
    expect(frame?.src).toContain(getCalendlyClassUrl());
    expect(frame?.src).toContain("utm_content=pack-10");
    expect(screen.getByRole("link", { name: /Open in Calendly/u })).toHaveAttribute(
      "href",
      getCalendlyClassUrl(),
    );

    fireEvent.change(session, { target: { value: "consultation" } });
    flush();
    expect(frame).not.toBeInTheDocument();
    expect(dialog.querySelector("iframe")?.src).toContain(getCalendlyIntroUrl());
    expect(screen.getByRole("link", { name: /Open in Calendly/u })).toHaveAttribute(
      "href",
      getCalendlyIntroUrl(),
    );
  });
});
