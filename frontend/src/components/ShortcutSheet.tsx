import { WorkstationDialog } from "./WorkstationDialog";

const groups = [
  ["Global", [["Ctrl/Cmd+K", "Open the command palette"], ["?", "Open this shortcut sheet"], ["Esc", "Close the active dialog"]]],
  ["Queue Review Stream", [["J / K", "Next / previous item"], ["1 / 2 / 3", "Follow up / Needs check / Routine"], ["S", "Skip the current item"]]],
  ["Case View", [["ArrowLeft / ArrowRight", "Previous / next object (or change tabs when a tab is focused)"], ["Esc", "Return to the queue when no dialog is open"]]],
] as const;

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  return (
    <WorkstationDialog onClose={onClose} title="Keyboard shortcuts">
      {groups.map(([title, rows]) => (
        <section className="mt-4" key={title}>
          <h3 className="font-semibold text-white">{title}</h3>
          <dl className="mt-2 text-sm">
            {rows.map(([key, description]) => (
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 border-t border-workstation-line py-2" key={key}>
                <dt><kbd>{key}</kbd></dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </WorkstationDialog>
  );
}
