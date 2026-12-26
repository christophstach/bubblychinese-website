export function BuyLink(props: { id: string }) {
  return (
    <a id={props.id} href="/packages" class="bc-text-button">
      Buy a package
    </a>
  );
}
