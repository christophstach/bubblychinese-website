import { createSignal, createUniqueId, For } from "solid-js";

export interface AccordionItem {
  id: string;
  question: string;
  answer: string;
}

export interface AccordionProps {
  items: readonly AccordionItem[];
  defaultOpenId?: string | undefined;
  allowMultiple?: boolean | undefined;
  class?: string | undefined;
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

  const handleKeyDown = (index: number, event: KeyboardEvent) => {
    const count = props.items.length;
    if (count === 0) return;

    let targetIndex: number | undefined;
    if (event.key === "ArrowDown") {
      targetIndex = (index + 1) % count;
    } else if (event.key === "ArrowUp") {
      targetIndex = (index - 1 + count) % count;
    } else if (event.key === "Home") {
      targetIndex = 0;
    } else if (event.key === "End") {
      targetIndex = count - 1;
    }

    if (targetIndex === undefined) return;
    const targetItem = props.items[targetIndex];
    if (!targetItem) return;

    event.preventDefault();
    document.getElementById(`${instanceId}-trigger-${targetItem.id}`)?.focus();
  };

  return (
    <div class={["bc-accordion", props.class].filter(Boolean).join(" ")}>
      <For each={props.items}>
        {(item, index) => {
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
                  onClick={() => {
                    toggleItem(item.id);
                  }}
                  onKeyDown={(event) => {
                    handleKeyDown(index(), event);
                  }}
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
              <div
                id={panelId}
                aria-labelledby={triggerId}
                hidden={!isOpen()}
                class="bc-accordion__panel"
              >
                {item.answer}
              </div>
            </div>
          );
        }}
      </For>
    </div>
  );
}
