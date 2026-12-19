import { Accordion } from "@bubblychinese/ui";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { YouTubeFacade } from "../src/components/YouTubeFacade";
import { ogCoverUrl } from "../src/lib/assets";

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
});
