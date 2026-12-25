import { createUniqueId } from "solid-js";

// Stands behind the whole page, so its ID only matches if everything before it was built alike.
export default function IdProbe() {
  const id = createUniqueId();
  if (typeof window !== "undefined") globalThis.clientProbeId = id;
  return <span hidden data-probe={id} />;
}
