import { Accordion } from "@bubblychinese/ui";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { RouterProvider } from "@tanstack/solid-router";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { YouTubeFacade } from "../src/components/YouTubeFacade";
import { ogCoverUrl } from "../src/lib/assets";
import { getMembersUrl } from "../src/lib/env";
import { createAppRouter } from "../src/router";

async function renderApp(url: string) {
  const router = createAppRouter({ url });
  await router.load();
  return render(() => <RouterProvider router={router} />);
}

describe("Interactive Solid components", () => {
  it("toggles Accordion panels and supports keyboard navigation", () => {
    const items = [
      { id: "first", question: "First question?", answer: "First answer." },
      { id: "second", question: "Second question?", answer: "Second answer." },
    ] as const;

    render(() => <Accordion items={items} />);

    const firstButton = screen.getByRole("button", { name: "First question?" });
    const secondButton = screen.getByRole("button", { name: "Second question?" });

    expect(firstButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("First answer.")).not.toBeVisible();

    fireEvent.click(firstButton);
    flush();
    expect(firstButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("First answer.")).toBeVisible();

    fireEvent.keyDown(firstButton, { key: "ArrowDown" });
    expect(secondButton).toHaveFocus();

    fireEvent.click(secondButton);
    flush();
    expect(firstButton).toHaveAttribute("aria-expanded", "false");
    expect(secondButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Second answer.")).toBeVisible();
  });

  it("defers YouTube iframe loading until the play button is clicked", () => {
    render(() => (
      <YouTubeFacade
        videoId="dQw4w9WgXcQ"
        title="Intro Video"
        posterSrc={ogCoverUrl}
        posterAlt="Video preview poster"
      />
    ));

    expect(document.querySelector("iframe")).not.toBeInTheDocument();

    const playButton = screen.getByRole("button", { name: "Play video: Intro Video" });
    fireEvent.click(playButton);
    flush();

    const iframe = screen.getByTitle("Intro Video");
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0",
    );
  });

  it("renders quiet Sign in links in SiteHeader and SiteFooter pointing to the student portal", async () => {
    await renderApp("/");

    const membersUrl = getMembersUrl();
    const headerSignIn = document.getElementById("header-link-signin");
    const footerSignIn = document.getElementById("footer-link-signin");

    expect(headerSignIn).toBeInTheDocument();
    expect(headerSignIn).toHaveTextContent("Sign in");
    expect(headerSignIn).toHaveAttribute("href", membersUrl);
    expect(headerSignIn?.getAttribute("target")).toBeNull();

    expect(footerSignIn).toBeInTheDocument();
    expect(footerSignIn).toHaveTextContent("Sign in");
    expect(footerSignIn).toHaveAttribute("href", membersUrl);
    expect(footerSignIn?.getAttribute("target")).toBeNull();
  });

  it("exposes Sign in inside the mobile nav drawer and closes the drawer on Escape", async () => {
    await renderApp("/");

    const toggle = document.getElementById("mobile-menu-toggle");
    expect(toggle).toBeInTheDocument();
    expect(document.getElementById("mobile-nav-drawer")).not.toBeInTheDocument();

    if (toggle) {
      fireEvent.click(toggle);
    }
    flush();

    const drawer = document.getElementById("mobile-nav-drawer");
    expect(drawer).toBeInTheDocument();

    const mobileSignIn = drawer?.querySelector("#mobile-nav-link-signin") ?? null;
    expect(mobileSignIn).toBeInTheDocument();
    expect(mobileSignIn).toHaveTextContent("Sign in");
    expect(mobileSignIn).toHaveAttribute("href", getMembersUrl());
    expect(mobileSignIn?.getAttribute("target")).toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    flush();

    expect(document.getElementById("mobile-nav-drawer")).not.toBeInTheDocument();
  });
});
