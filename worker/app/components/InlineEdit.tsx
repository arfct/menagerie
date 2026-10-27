import { useEffect, useRef, useState, type ElementType, type ReactNode } from "react";

// Text edited where it stands (plans/09): a collection's name and its
// description. Clicking the text turns it into a field with the same type,
// the same room, and the same faint border, so nothing changes but the
// caret. Enter or leaving the field saves; Escape puts the words back.
//
// IMPORTANT: opening the field never moves the page. It takes exactly the
// height the text had, even where the source is longer than what it showed
// (markdown), scrolling inside, and grows only by the lines typed.

export function InlineEdit({ as: Tag = "p", value, placeholder, onSave, canEdit, className = "", multiline = false, maxLength, label, render, aside, autoEdit = false, onClose }: {
  as?: ElementType;
  value: string;
  /** How the words show when not being edited (markdown, say); the field still holds the source. */
  render?: (value: string) => ReactNode;
  placeholder?: ReactNode;
  onSave: (value: string) => void;
  canEdit: boolean;
  className?: string;
  multiline?: boolean;
  maxLength?: number;
  label: string;
  /** Shown under the field while it's being edited, out of the flow, so nothing around it moves. */
  aside?: ReactNode;
  /** Opens as a field, for one that was just asked for. */
  autoEdit?: boolean;
  /** Called when editing ends, saved or not. */
  onClose?: () => void;
}) {
  const [editing, setEditing] = useState(autoEdit);
  const [draft, setDraft] = useState(value);
  const field = useRef<HTMLTextAreaElement>(null);
  const shownRef = useRef<HTMLElement>(null);
  // The height the text had when it was clicked, and how tall the source was then.
  const room = useRef<{ height: number | null; width: number | null; start: number | null }>({ height: null, width: null, start: null });

  const fit = () => {
    const el = field.current;
    if (!el) return;
    el.style.height = "0px";
    const content = el.scrollHeight;
    const { height } = room.current;
    room.current.start ??= content;
    const next = height === null ? content : Math.max(height, height + content - room.current.start);
    el.style.height = `${next}px`;
    el.style.overflowY = content > next ? "auto" : "hidden";
  };
  const open = () => {
    const box = shownRef.current?.getBoundingClientRect();
    // The width too: a width in ch (.measure) would change with the field's font, and rewrap the words.
    room.current = { height: box?.height || null, width: box?.width || null, start: null };
    if (field.current && room.current.width) field.current.style.width = `${room.current.width}px`;
    setDraft(value);
    setEditing(true);
  };
  useEffect(() => {
    if (!editing) return;
    if (field.current && room.current.width) field.current.style.width = `${room.current.width}px`;
    fit();
    const el = field.current;
    // The caret lands at the end of the words, as if the text had been a field all along.
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next !== value) onSave(next);
    onClose?.();
  };
  const cancel = () => {
    setDraft(value);
    setEditing(false);
    onClose?.();
  };

  if (editing) {
    const textarea = (
      <textarea
        ref={field}
        className={`inline-edit ${className}`}
        style={{ fieldSizing: "fixed" } as React.CSSProperties}
        value={draft}
        rows={1}
        maxLength={maxLength}
        placeholder={typeof placeholder === "string" ? placeholder : undefined}
        aria-label={label}
        onChange={(e) => {
          setDraft(e.target.value);
          fit();
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          } else if (e.key === "Enter" && (!multiline || e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            commit();
          }
        }}
      />
    );
    if (!aside) return textarea;
    return (
      <div className="relative">
        {textarea}
        <div className="inline-edit-aside">{aside}</div>
      </div>
    );
  }
  const shown = value ? (render ? render(value) : value) : placeholder;
  if (!canEdit) return value ? <Tag className={className}>{render ? render(value) : value}</Tag> : null;
  return (
    <Tag
      ref={shownRef}
      className={`inline-editable ${className} ${value ? "" : "inline-empty"}`}
      role="button"
      tabIndex={0}
      title={`Edit ${label.toLowerCase()}`}
      onClick={open}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
    >
      {shown}
    </Tag>
  );
}
