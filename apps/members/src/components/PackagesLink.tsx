const address =
  (import.meta.env.VITE_SITE_URL ?? "https://bubblychinese.academy").replace(/\/+$/u, "") +
  "/pricing";

export function PackagesLink(props: { id: string }) {
  return (
    <a id={props.id} href={address} class="bc-text-button">
      See lesson packages <span aria-hidden="true">↗</span>
    </a>
  );
}
