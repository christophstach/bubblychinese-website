import { createFileRoute } from "@tanstack/solid-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <section class="mx-auto max-w-3xl px-6 py-16">
      <h1 class="text-4xl font-semibold">Bubbly Chinese</h1>
      <p class="mt-4 text-lg">Mandarin Chinese learning platform.</p>
    </section>
  );
}
