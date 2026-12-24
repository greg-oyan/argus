import type { Ref } from "react";
import { stateButton } from "../RouteState";

interface CaseErrorStateProps {
  message?: string;
  onRetry?: () => void;
  retryRef?: Ref<HTMLButtonElement>;
}

export function CaseErrorState({ message = "The case-file JSON could not be loaded.", onRetry, retryRef }: CaseErrorStateProps) {
  return (
    <div className="m-4 flex h-full min-h-[320px] items-center justify-center border border-dashed border-workstation-line bg-workstation-panel/60 p-8 text-center">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-workstation-red">
          Case Data Unavailable
        </p>
        <p className="mt-3 max-w-md text-sm leading-6 text-workstation-muted" role="alert">{message}</p>
        {onRetry && <button className={stateButton} onClick={onRetry} ref={retryRef} type="button">Retry</button>}
      </div>
    </div>
  );
}
