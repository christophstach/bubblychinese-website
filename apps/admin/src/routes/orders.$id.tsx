import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { OrderDetail } from "../components/OrderDetail";

export const Route = createFileRoute("/orders/$id")({
  component: OrderPage,
});

function OrderPage() {
  const params = Route.useParams();
  return (
    <SignedInPage
      portal="admin"
      title="Order"
      path="/orders"
      back={{ id: "order-back", href: "/orders", label: "All orders" }}
    >
      {() => <OrderDetail id={params().id} />}
    </SignedInPage>
  );
}
