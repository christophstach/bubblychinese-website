import { JSDOM } from "jsdom";
import { expect, test } from "vitest";
import { renderSsrDocument } from "./renderSsrDocument";

const ORIGIN = "https://bubblychinese.academy";
const page = new JSDOM(await renderSsrDocument("/privacy", ORIGIN)).window.document;
const headings = [...page.querySelectorAll(".bc-legal__heading")];

test("a visitor reads that Cloudflare sends the emails and what it receives", () => {
  const heading = headings.find((one) => one.textContent === "5. Emails From Us");
  const text = heading?.parentElement?.querySelector(".bc-legal__text")?.textContent;
  // The whole text, so that no promise about storage or tracking slips in.
  expect(text).toBe(
    "We email you an invitation to your student account and, when you ask for it, a link to set " +
      "a new password or help with signing in. Cloudflare sends these emails for us. It receives " +
      "your email address and the content of the email, including the one-time link.",
  );
});

test("a visitor reads what Zoom receives when a room is created", () => {
  const heading = headings.find((one) => one.textContent?.startsWith("6."));
  const texts = [...(heading?.parentElement?.querySelectorAll(".bc-legal__text") ?? [])];
  // Rooms of their own are Ines's choice, so the text has to be true with and without them.
  expect(texts.map((text) => text.textContent)).toContain(
    "Calls and lessons take place on Zoom. If we create a separate Zoom room for your booking, " +
      "we tell Zoom only what kind of appointment it is, not your name, your email address or " +
      "what you want to learn.",
  );
});

test("the sections are numbered from 1 to 7 without a gap", () => {
  const numbers = headings.map((heading) => heading.textContent?.split(".")[0]);
  expect(numbers).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
});
