import { useEffect, useRef, useState } from "react";
import { Modal } from "../../components/Modal";
import { TextField } from "../hosts/fields";
import { useSessionStore } from "../../stores/sessionStore";
import { terminalManager } from "../terminal/terminalManager";
import { sameTarget, snippetTarget } from "./snippetTarget";
import { type PendingSnippet, useSnippetRunStore } from "../../stores/snippetRunStore";

/*
 * Mounted once in Layout. When a snippet with variables is requested, it prompts
 * for each {{variable}} before writing to the original terminal launch.
 * Snippets without variables skip the dialog entirely.
 */
export function SnippetRunner() {
  const pending = useSnippetRunStore((s) => s.pending);
  const notice = useSnippetRunStore((s) => s.notice);
  const invalidate = useSnippetRunStore((s) => s.invalidate);
  const current = useSessionStore(
    (s) =>
      !pending?.target ||
      sameTarget(
        pending.target,
        snippetTarget(s, pending.snippet.hostId, terminalManager.getBackendId),
      ),
  );
  const cancel = useSnippetRunStore((s) => s.cancel);

  useEffect(() => {
    if (pending && !current) invalidate(pending);
  }, [pending, current, invalidate]);

  if (notice) {
    return (
      <Modal open onOpenChange={(open) => !open && cancel()} title="Snippet cancelled" size="sm">
        <p role="alert" className="text-sm text-muted">
          {notice}
        </p>
      </Modal>
    );
  }
  if (!pending || !current) return null;
  return <SnippetPrompt key={pending.snippet.id} pending={pending} />;
}

function SnippetPrompt({ pending }: { pending: PendingSnippet }) {
  const firstField = useRef<HTMLInputElement>(null);
  const submit = useSnippetRunStore((s) => s.submit);
  const cancel = useSnippetRunStore((s) => s.cancel);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(pending.variables.map((name) => [name, ""])),
  );
  const onSubmit = () => submit(values);
  const label =
    pending.mode === "run" ? "Run" : pending.mode === "hosts" ? "Run on hosts" : "Insert";

  return (
    <Modal
      open
      onOpenChange={(open) => !open && cancel()}
      title={`${label}: ${pending.snippet.name}`}
      description={pending.target ? `Send to ${pending.target.title}` : undefined}
      initialFocus={firstField}
      footer={
        <>
          <button
            type="button"
            onClick={cancel}
            className="rounded-md border border-border px-3 py-1.5 text-sm text-muted hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSubmit}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:brightness-110"
          >
            {label}
          </button>
        </>
      }
    >
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {pending.variables.map((name, index) => (
          <TextField
            key={name}
            inputRef={index === 0 ? firstField : undefined}
            label={name}
            value={values[name] ?? ""}
            onChange={(value) => setValues((prev) => ({ ...prev, [name]: value }))}
            placeholder={`Value for {{${name}}}`}
            mono
          />
        ))}
        <button type="submit" className="hidden" aria-hidden />
      </form>
    </Modal>
  );
}
