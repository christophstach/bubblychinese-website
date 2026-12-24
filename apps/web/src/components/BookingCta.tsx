import { BobaMascot, buttonClasses } from "@bubblychinese/ui";
import { Link } from "@tanstack/solid-router";
import { getMembersUrl } from "../lib/env";

interface BookingCtaProps {
  idPrefix: string;
  eyebrow?: string;
  title?: string;
  description?: string;
}

export function BookingCta(props: BookingCtaProps) {
  const membersUrl = getMembersUrl();

  const eyebrow = () => props.eyebrow ?? "Get Started";
  const title = () => props.title ?? "Ready to start speaking Chinese with a smile?";
  const description = () =>
    props.description ??
    "Grab a spot for a fun, friendly 30-minute free intro call on Zoom—say hi, share your goals, and zero payment required!";

  return (
    <section aria-labelledby={`${props.idPrefix}-heading`} class="bc-container bc-final-cta">
      <div class="bc-final-cta__box">
        <div class="bc-final-cta__inner">
          <div class="bc-final-cta__lead">
            <BobaMascot mood="happy" size={96} class="bc-mascot--bob" />
            <div class="bc-final-cta__copy">
              <p class="bc-eyebrow">{eyebrow()}</p>
              <h2 id={`${props.idPrefix}-heading`} class="bc-final-cta__title">
                {title()}
              </h2>
              <p class="bc-final-cta__desc">{description()}</p>
            </div>
          </div>

          <div class="bc-final-cta__action">
            <Link
              id={`${props.idPrefix}-book`}
              to="/book/$kind"
              params={{ kind: "call" }}
              class={buttonClasses({ variant: "coral", size: "lg" })}
            >
              Book Free 30-Min Call
            </Link>
            <a id={`${props.idPrefix}-class`} href={membersUrl} class="bc-final-cta__secondary">
              Already a student? Sign in to book your lessons
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
