import { useLayoutEffect, useRef, type ReactNode } from "react";

export function WorkstationDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      aria-label={title}
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-auto border border-workstation-line bg-workstation-panel p-4 text-workstation-text shadow-xl backdrop:bg-black/60 sm:p-6"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        const { clientX, clientY, currentTarget, detail, target } = event;
        if (target !== currentTarget || detail === 0 || (clientX === 0 && clientY === 0)) return;
        const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
        if (clientX < left || clientX > right || clientY < top || clientY > bottom) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      ref={ref}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        <button className="argus-focus-visible min-h-11 border border-workstation-line px-3 text-sm" onClick={onClose} type="button">Close</button>
      </div>
      {children}
    </dialog>
  );
}
