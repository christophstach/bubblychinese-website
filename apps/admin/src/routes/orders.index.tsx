import { SignedInPage } from "@bubblychinese/portal-ui";
import { createFileRoute } from "@tanstack/solid-router";
import { OrderList } from "../components/OrderList";

export const Route = createFileRoute("/orders/")({
  component: () => (
    <SignedInPage portal="admin" title="Orders" path="/orders">
      {() => <OrderList />}
    </SignedInPage>
  ),
});
