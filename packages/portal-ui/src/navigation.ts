// Always loads a new page, so nothing private stays in memory.
export function go(url: string): void {
  window.location.assign(url);
}

export interface Arrival {
  token: string | null;
  error: string | null;
}

// Reads what an email link or a trip to Google left in the address, then removes it.
export function takeArrival(): Arrival {
  const { hash, search, pathname } = window.location;
  const token = hash.length > 1 ? hash.slice(1) : null;
  const error = new URLSearchParams(search).get("error");
  if (token !== null || error !== null)
    window.history.replaceState(window.history.state, "", pathname);
  return { token, error };
}

function reload(): void {
  window.location.reload();
}

// A new link opened in the same tab changes only the part after #, which loads nothing by itself.
export function loadNewLinks(): () => void {
  window.addEventListener("hashchange", reload);
  return () => {
    window.removeEventListener("hashchange", reload);
  };
}
