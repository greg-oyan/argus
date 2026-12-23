import { useId, useState, type FormEvent, type ReactNode } from "react";
import { downloadJson, notesForCase, saveNote, type ClassroomNote } from "../../lib/localCaseData";

const button = "argus-focus-visible border border-workstation-line px-3 py-2 text-sm text-white hover:border-workstation-accent";

export function ClassroomReflection({
  oid, caseVersion, note, onSave, children,
}: {
  oid: string;
  caseVersion: string | null;
  note?: ClassroomNote;
  onSave: (note: ClassroomNote) => void;
  children: ReactNode;
}) {
  const field = useId();
  const [draft, setDraft] = useState(note?.explanation ?? "");
  const [editing, setEditing] = useState(!note);
  const [status, setStatus] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim()) {
      setStatus("Write an explanation before saving.");
      return;
    }
    const saved = saveNote(oid, caseVersion, draft.trim());
    if (!saved) {
      setStatus("Your explanation could not be saved. Check this browser's storage settings and try again.");
      return;
    }
    onSave(saved);
    setEditing(false);
    setStatus("Explanation saved on this browser.");
  }

  return (
    <div className={note ? "mx-auto grid max-w-6xl items-start gap-4 px-4 pb-8 lg:grid-cols-2" : "mx-auto max-w-3xl px-4 pb-8"}>
      <section aria-label="Student explanation" className="border border-workstation-line bg-workstation-panel p-4 sm:p-6">
        <h2 className="text-xl font-semibold text-white">Your explanation</h2>
        {editing ? (
          <form className="mt-4 space-y-3" onSubmit={submit}>
            <label className="block text-workstation-text" htmlFor={field}>
              Write your own explanation of the light curve and evidence before seeing Argus's summary.
            </label>
            <textarea className="argus-focus-visible w-full border border-workstation-line bg-workstation-bg p-3 text-white" id={field} onChange={(event) => setDraft(event.currentTarget.value)} required rows={5} value={draft} />
            <button className={button} type="submit">{note ? "Save Changes" : "Save & Reveal Argus's Summary"}</button>
          </form>
        ) : (
          <>
            <p className="my-4 whitespace-pre-wrap break-words text-workstation-text">{note?.explanation}</p>
            <button className={button} onClick={() => setEditing(true)} type="button">Edit explanation</button>
          </>
        )}
        <button className={`${button} mt-4 block`} onClick={() => downloadJson("argus-classroom-notes.json", notesForCase(oid, caseVersion))} type="button">Export Classroom Notes (JSON)</button>
        <p className="mt-2 text-sm text-workstation-text" role="status">{status}</p>
      </section>
      {note ? (
        <section aria-label="Argus's summary" className="min-w-0 border border-workstation-line">
          <h2 className="px-4 pt-4 text-xl font-semibold text-white sm:px-6">Argus's Summary</h2>
          {children}
        </section>
      ) : null}
    </div>
  );
}
