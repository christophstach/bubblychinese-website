import type { Lesson, LessonPackage, Me, MyExpiring, OpenOrder } from "@bubblychinese/contracts";
import { forgetAnswers } from "@bubblychinese/portal";
import { ProfileView } from "../src/components/ProfileView";
import { SignedInPage } from "@bubblychinese/ui/portal";
import { buttonClasses } from "@bubblychinese/ui";
import { go } from "@bubblychinese/portal/navigation";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import axe from "axe-core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BuyLink } from "../src/components/BuyLink";
import { ExpiryNotice } from "../src/components/ExpiryNotice";
import { MyPackages } from "../src/components/MyPackages";
import { NextLesson } from "../src/components/NextLesson";
import { OpenOrders } from "../src/components/OpenOrders";

vi.mock("@bubblychinese/portal/navigation", async (original) => ({
  ...(await original<object>()),
  go: vi.fn(),
}));

const at = (iso: string) => Date.parse(iso);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = at("2027-01-04T08:00Z");
const EARLIEST = at("2027-01-12T09:00Z");
const LATER = at("2027-01-15T10:00Z");
const PAST = at("2027-01-02T09:00Z");

const lesson = (change: Partial<Lesson> = {}): Lesson => {
  const { startsAt = EARLIEST } = change;
  return {
    id: "l-1",
    kind: "lesson",
    startsAt,
    endsAt: startsAt + 50 * MINUTE,
    timezone: "Europe/Berlin",
    state: "booked",
    outcome: null,
    changing: null,
    seriesId: null,
    covered: "package",
    outstanding: false,
    freeUntil: startsAt - 24 * HOUR,
    zoomUrl: "https://zoom.example.test/j/1",
    ...change,
  };
};

const me: Me = {
  userId: "u-1",
  portal: "members",
  roles: ["member"],
  studentId: "s-1",
};
const profile = {
  id: "s-1",
  name: "Mei Chen",
  email: "mei@example.test",
};
const pack: LessonPackage = {
  id: "p-1",
  reference: "BCA-1A2B3C",
  granted: 10,
  available: 6,
  startsOn: "2027-01-01",
  lastDay: "2027-03-01",
  expired: false,
};
const expiring: MyExpiring = {
  lessons: 2,
  lastDay: "2027-01-18",
  late: false,
};
const openOrder: OpenOrder = {
  id: "o-1",
  reference: "BCA-9Z8Y7X",
  lessons: 24,
  weeks: 16,
  amountCents: 84_000,
  method: "wise",
  instructions: "Wise: ines@example.test",
};

type Answer = () => Response | Promise<Response>;
const routes = new Map<string, Answer>();
const json = (body: unknown) => () => Response.json(body);
const status = (code: number) => () => new Response(null, { status: code });

beforeEach(() => {
  vi.stubEnv("TZ", "Europe/Berlin");
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  forgetAnswers();
  routes.clear();
  vi.mocked(go).mockClear();
  history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) => {
    const url = new URL(path, "https://members.example.test");
    const route = (init?.method ?? "GET") + " " + url.pathname;
    const answer = routes.get(route) ?? status(500);
    return Promise.resolve(answer());
  });
});

afterEach(() => {
  forgetAnswers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("NextLesson picks the earliest upcoming lesson, shows Zoom and extra count, and passes axe", async () => {
  routes.set(
    "GET /api/v1/member/lessons",
    json([
      lesson({ id: "l-past", startsAt: PAST, zoomUrl: "https://zoom.example.test/j/past" }),
      lesson({
        id: "l-cancelled",
        startsAt: at("2027-01-08T09:00Z"),
        state: "cancelled",
        zoomUrl: "https://zoom.example.test/j/cancelled",
      }),
      lesson({ id: "l-later", startsAt: LATER, zoomUrl: "https://zoom.example.test/j/later" }),
      lesson({ id: "l-next", startsAt: EARLIEST, zoomUrl: "https://zoom.example.test/j/next" }),
    ]),
  );

  const { container } = render(() => <NextLesson />);

  expect(await screen.findByRole("heading", { level: 2, name: "Next lesson" })).toBeVisible();
  const zoom = await screen.findByRole("link", { name: /^Open Zoom/u });
  expect(zoom).toHaveAttribute("id", "home-next-zoom");
  expect(zoom).toHaveAttribute("href", "https://zoom.example.test/j/next");
  expect(zoom).toHaveAttribute("target", "_blank");
  expect(zoom).toHaveAttribute("rel", "noopener noreferrer");
  expect(zoom).toHaveTextContent(/12 January 2027/u);

  const allLessons = screen.getByRole("link", { name: "All lessons" });
  expect(allLessons).toHaveAttribute("id", "home-all-lessons");
  expect(allLessons).toHaveAttribute("href", "/lessons");

  expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/10:00–10:50/u);
  expect(container.querySelector(".bc-leaf__day")).toHaveTextContent("12");
  expect(screen.getByText("Booked")).toBeVisible();
  expect(screen.getByText("And 1 more upcoming.")).toBeVisible();

  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations.map(({ id }) => id)).toEqual([]);
});

test.each([
  ["empty", ""],
  ["javascript:", "javascript:alert(1)"],
  ["http:", "http://zoom.example.test/j/1"],
])(
  "NextLesson omits #home-next-zoom and .bc-portal-actions when zoomUrl is %s and no more lessons",
  async (_, zoomUrl) => {
    routes.set("GET /api/v1/member/lessons", json([lesson({ id: "l-only", zoomUrl })]));

    const { container } = render(() => <NextLesson />);

    expect(await screen.findByRole("heading", { level: 3 })).toHaveTextContent(/10:00–10:50/u);
    expect(container.querySelector("#home-next-zoom")).toBeNull();
    expect(container.querySelector(".bc-portal-actions")).toBeNull();
    expect(screen.getByRole("link", { name: "All lessons" })).toHaveAttribute("href", "/lessons");
  },
);

test("NextLesson shows empty state with Book your next lesson CTA and recovers from 503 via Try again", async () => {
  routes.set("GET /api/v1/member/lessons", status(503));
  render(() => <NextLesson />);

  expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t load/u);
  expect(screen.queryByRole("link", { name: "All lessons" })).toBeNull();

  routes.set(
    "GET /api/v1/member/lessons",
    json([
      lesson({ id: "l-past", startsAt: PAST }),
      lesson({ id: "l-cancel", state: "cancelled" }),
    ]),
  );
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByText("No upcoming lesson booked.")).toBeVisible();
  const book = screen.getByRole("link", { name: "Book your next lesson" });
  expect(book).toHaveAttribute("id", "home-next-book");
  expect(book).toHaveAttribute("href", "/book");
  expect(screen.getByRole("link", { name: "All lessons" })).toHaveAttribute("href", "/lessons");
});

test("Home start page renders nav tab, next lesson, lessons left, open orders, direct links, details, and passes axe", async () => {
  routes.set("GET /api/v1/me", json(me));
  routes.set("GET /api/v1/member/lessons", json([lesson()]));
  routes.set("GET /api/v1/member/expiring", json([expiring]));
  routes.set("GET /api/v1/member/packages", json([pack]));
  routes.set("GET /api/v1/member/orders", json([openOrder]));
  routes.set("GET /api/v1/member/profile", json(profile));

  const { container } = render(() => (
    <SignedInPage portal="members" title="Home" path="/">
      {() => (
        <div class="bc-columns">
          <div class="bc-column bc-column--wide">
            <NextLesson />
            <section class="bc-portal-section" aria-labelledby="profile-lessons">
              <h2 id="profile-lessons">Lessons</h2>
              <ExpiryNotice />
              <MyPackages />
              <div class="bc-portal-actions">
                <a id="profile-book-link" href="/book" class={buttonClasses()}>
                  Book a lesson
                </a>
                <BuyLink id="profile-packages-link" />
              </div>
            </section>
            <OpenOrders />
          </div>
          <div class="bc-column">
            <section class="bc-portal-section" aria-labelledby="profile-details">
              <h2 id="profile-details">Your details</h2>
              <ProfileView />
            </section>
          </div>
        </div>
      )}
    </SignedInPage>
  ));

  expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  const homeTab = screen.getByRole("link", { name: "Home" });
  expect(homeTab).toHaveAttribute("id", "nav-link-home");
  expect(homeTab).toHaveAttribute("aria-current", "page");

  await waitFor(() => {
    expect(screen.getByRole("link", { name: /^Open Zoom/u })).toBeVisible();
    expect(screen.getByText(/6 lessons left/u)).toBeVisible();
    expect(screen.getByText(/Valid from 1 January 2027 to 1 March 2027/u)).toBeVisible();
    expect(screen.getByText(/2 lessons expire on 18 January 2027/u)).toBeVisible();
    expect(
      screen.getByRole("heading", { level: 2, name: "Waiting for your payment" }),
    ).toBeVisible();
    expect(screen.getByText("$840 USD")).toBeVisible();
    expect(screen.getByText("Wise: ines@example.test")).toBeVisible();
    expect(screen.getByText("Mei Chen")).toBeVisible();
    expect(screen.getByText("mei@example.test")).toBeVisible();
  });

  const book = screen.getByRole("link", { name: "Book a lesson" });
  expect(book).toHaveAttribute("id", "profile-book-link");
  expect(book).toHaveAttribute("href", "/book");

  const buy = screen.getByRole("link", { name: "Buy a package" });
  expect(buy).toHaveAttribute("id", "profile-packages-link");
  expect(buy).toHaveAttribute("href", "/packages");

  const { violations } = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations.map(({ id }) => id)).toEqual([]);
});
