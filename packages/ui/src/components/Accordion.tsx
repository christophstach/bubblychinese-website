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
    <div class={["bc-accordion", props.class].filter(Boolean).join(" ")}>
      <For each={props.items}>
        {(item) => {
          const triggerId = `${instanceId}-trigger-${item.id}`;
          const panelId = `${instanceId}-panel-${item.id}`;
          const isOpen = () => openIds().includes(item.id);

          return (
            <div class="bc-accordion__item">
              <h3 class="bc-accordion__heading">
                <button
                  type="button"
                  id={triggerId}
                  aria-expanded={isOpen() ? "true" : "false"}
                  aria-controls={panelId}
                  onClick={() => toggleItem(item.id)}
                  class="bc-accordion__trigger"
                >
                  <span>{item.question}</span>
                  <svg
                    class={[
                      "bc-accordion__chevron",
                      isOpen() ? "bc-accordion__chevron--open" : undefined,
                    ]
                      .filter(Boolean)
                      .join(" ")}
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
                class="bc-accordion__panel"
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
