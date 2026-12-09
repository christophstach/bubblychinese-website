import { createSignal, createUniqueId, For } from "solid-js";

export interface AccordionItem {
  id: string;
  question: string;
  answer: string;
}

export interface AccordionProps {
  items: readonly AccordionItem[];
  defaultOpenId?: string;
  allowMultiple?: boolean;
  class?: string;
}

export function Accordion(props: AccordionProps) {
  const instanceId = createUniqueId();
  const [openIds, setOpenIds] = createSignal<readonly string[]>(
    props.defaultOpenId ? [props.defaultOpenId] : [],
  );

  const toggleItem = (id: string) => {
    setOpenIds((current) => {
      const isAlreadyOpen = current.includes(id);
      if (props.allowMultiple) {
        return isAlreadyOpen ? current.filter((openId) => openId !== id) : [...current, id];
      }
      return isAlreadyOpen ? [] : [id];
    });
  };

  return (
    <div class={["flex flex-col gap-3", props.class].filter(Boolean).join(" ")}>
      <For each={props.items}>
        {(item) => {
          const triggerId = `${instanceId}-trigger-${item.id}`;
          const panelId = `${instanceId}-panel-${item.id}`;
          const isOpen = () => openIds().includes(item.id);

          return (
            <div class="overflow-hidden rounded-2xl border border-border bg-surface transition-colors duration-150">
              <h3 class="m-0">
                <button
                  type="button"
                  id={triggerId}
                  aria-expanded={isOpen() ? "true" : "false"}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  class="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left font-sans text-base font-semibold text-ink transition-colors duration-150 hover:bg-cream-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-coral-dark sm:px-6 sm:py-5"
                >
                  <span>{item.question}</span>
                  <svg
                    class={[
                      "h-5 w-5 shrink-0 text-caramel-dark transition-transform duration-200",
                      isOpen() ? "rotate-180" : "rotate-0",
                    ].join(" ")}
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M5 7.5L10 12.5L15 7.5"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                </button>
              </h3>
              <section
                id={panelId}
                aria-labelledby={triggerId}
                hidden={!isOpen()}
                class="border-t border-border/70 px-5 py-4 font-sans text-sm leading-relaxed text-ink-secondary sm:px-6 sm:py-5 sm:text-base"
              >
                {item.answer}
              </section>
            </div>
          );
        }}
      </For>
    </div>
  );
}
