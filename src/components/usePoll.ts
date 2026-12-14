"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "./toast";

/** Fetch JSON and refresh every `ms`. Returns data, error and a manual reload. */
export function usePoll<T>(url: string | null, ms = 5000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef(url);
  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const load = useCallback(async () => {
    const u = urlRef.current;
    if (!u) return;
    try {
      const r = await fetch(u, { cache: "no-store" });
      const j = await r.json();
      if (urlRef.current !== u) return; // stale response
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      setData(j);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    load();
    if (!url) return;
    const id = setInterval(load, ms);
    return () => clearInterval(id);
  }, [url, ms, load]);

  return { data, error, reload: load };
}

export class ApiError extends Error {
  constructor(msg: string, public status: number, public details?: { implausible?: string[] }) {
    super(msg);
  }
}

/** JSON request. Errors are shown as a toast (401 links to the login page) and re-thrown. */
export async function send(url: string, method: string, body?: unknown, opts: { quiet?: boolean } = {}) {
  const r = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const j = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) {
    const err = new ApiError(j?.error ?? r.statusText, r.status, j?.details);
    if (!opts.quiet) notify(err.message, "bad", r.status === 401 ? { href: "/login", label: "Log in" } : undefined);
    throw err;
  }
  return j;
}
