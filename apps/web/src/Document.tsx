import { HydrationScript } from "@solidjs/web";
import type { ParentProps } from "solid-js";

export default function Document(props: ParentProps) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <meta name="theme-color" content="#FAF6EE" />
        <HydrationScript />
      </head>
      <body class="min-h-screen bg-cream font-sans text-ink antialiased selection:bg-caramel-soft selection:text-ink">
        {props.children}
      </body>
    </html>
  );
}
