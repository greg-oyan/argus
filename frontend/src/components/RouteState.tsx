import type { ReactNode } from "react";

export function RouteState({ children }: { children: ReactNode }) {
  return <div className="mx-auto grid min-h-[20rem] w-full max-w-xl place-items-center px-4 py-8 text-center">
    <div className="w-full border border-workstation-line bg-workstation-panel p-6">{children}</div>
  </div>;
}

export function QueueSkeleton() {
  return (
    <div className="mt-5 space-y-2" aria-hidden="true">
      <div className="mx-auto h-4 w-2/3 rounded bg-workstation-line/50" />
      <div className="mx-auto h-4 w-1/2 rounded bg-workstation-line/50" />
      <div className="mx-auto h-20 rounded bg-workstation-line/25" />
    </div>
  );
}

export function EmptyIllustration() {
  return <svg aria-hidden="true" className="mx-auto mb-4 h-10 w-10 text-workstation-accent" fill="none" viewBox="0 0 40 40" stroke="currentColor" strokeWidth="2">
    <path d="M6 7h28v26H6zM6 24h8l3 4h6l3-4h8M13 14h14M13 19h9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export const stateButton = "argus-focus-visible mt-4 inline-flex min-h-11 items-center border border-workstation-accent bg-workstation-accent px-4 text-sm font-semibold text-workstation-bg";
