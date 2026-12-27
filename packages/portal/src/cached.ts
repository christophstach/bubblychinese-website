import type { FailureTag } from "@bubblychinese/contracts";
import { notifyManager, QueryClient, QueryObserver, type QueryKey } from "@tanstack/query-core";
import { createSignal, onSettled } from "solid-js";
import { whenChanged, type Result } from "./client";
import { goToLogin } from "./session";
import type { PrivateState } from "./private";

const MINUTE_MS = 60_000;

// Remembers answers for the next page that needs them. Only in this tab's memory, and only until
// somebody signs out, the session ends or the page loads anew. Nothing is ever written here on the
// server, where every visitor would share it.
const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      networkMode: "always",
      gcTime: 15 * MINUTE_MS,
      // The pages decide by themselves when a returning tab asks again.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});
// Whoever waits for an answer finds it on the page right away.
notifyManager.setScheduler((notify) => {
  notify();
});

export function forgetAnswers(): void {
  client.clear();
}
// After a change, only what is on the page asks again. Anything else could show the state before.
// When a session begins or ends, nothing may stay, because it can belong to somebody else.
whenChanged((change) => {
  if (change === "session") forgetAnswers();
  else client.removeQueries({ type: "inactive" });
});

class Refused extends Error {
  readonly failure: FailureTag;
  constructor(failure: FailureTag) {
    super(failure);
    this.failure = failure;
  }
}
const isOver = (error: Error | null) =>
  error instanceof Refused &&
  (error.failure === "Unauthenticated" || error.failure === "Forbidden");

interface CachedOptions {
  // How long an answer counts as new, so that the next page doesn't ask again.
  freshFor?: number;
}

// Like createPrivate, but shows at once what an earlier page has read under this key and asks again
// in the background. Everything on a page that uses the same key shares one answer.
export function createCached<T extends object>(
  key: QueryKey,
  load: (signal: AbortSignal) => Promise<Result<T>>,
  { freshFor = 0 }: CachedOptions = {},
) {
  const observer = new QueryObserver<T>(client, {
    queryKey: key,
    queryFn: async ({ signal }) => {
      const result = await load(signal);
      if (result.ok) return result.value;
      throw new Refused(result.failure);
    },
    staleTime: freshFor,
  });
  const known = client.getQueryData<T>(key);
  const [state, setState] = createSignal<PrivateState<T>>(
    known === undefined ? { status: "loading" } : { status: "ready", value: known },
  );
  let left = false;

  const end = () => {
    forgetAnswers();
    setState({ status: "signed-out" });
    goToLogin();
  };
  // Whether an answer arrived.
  const read = async (keeps: boolean): Promise<boolean> => {
    const { status, error } = await observer.refetch();
    if (left) return false;
    if (status === "error" && !keeps && !isOver(error)) setState({ status: "failed" });
    return status === "success";
  };
  const refresh = async () => {
    await read(false);
  };
  // Keeps what is shown if the answer doesn't arrive, for repeated looks at the same thing.
  const reload = () => read(true);
  // Shows what another answer has told. An older answer on its way no longer counts.
  const put = (value: T) => {
    void client.cancelQueries({ queryKey: key, exact: true });
    client.setQueryData(key, value);
  };
  const clear = () => {
    forgetAnswers();
    setState({ status: "signed-out" });
  };
  // For an answer that the next page shouldn't start with.
  const forget = () => {
    client.removeQueries({ queryKey: key, exact: true });
  };
  onSettled(() => {
    let seen = known;
    let updated = client.getQueryState(key)?.dataUpdatedAt;
    const stop = observer.subscribe(({ status, data, error, dataUpdatedAt, isFetching }) => {
      if (isOver(error)) end();
      else if (status === "error") {
        // Reads what is shown now, so a first answer that is still missing counts as failed.
        if (!isFetching && data === undefined) setState({ status: "failed" });
      } else if (data !== undefined && (dataUpdatedAt !== updated || data !== seen)) {
        updated = dataUpdatedAt;
        seen = data;
        setState({ status: "ready", value: data });
      }
    });
    return () => {
      left = true;
      stop();
    };
  });
  const value = () => {
    const current = state();
    return current.status === "ready" ? current.value : undefined;
  };
  return { status: () => state().status, value, refresh, reload, put, clear, forget };
}
