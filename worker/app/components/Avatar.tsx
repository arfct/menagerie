import type { Person } from "../lib/types";

export function Avatar({ person, size = 32, className = "" }: { person: Pick<Person, "display_name" | "avatar" | "handle">; size?: number; className?: string }) {
  const initial = (person.display_name || person.handle || "?").trim().charAt(0).toUpperCase();
  return person.avatar ? (
    <img src={person.avatar} alt="" width={size} height={size} className={`rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span className={`inline-grid place-items-center rounded-full bg-tertiary-container text-on-tertiary-container font-medium ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden>
      {initial}
    </span>
  );
}

export function AvatarGroup({ people, max = 5, size = 28 }: { people: Pick<Person, "display_name" | "avatar" | "handle" | "id">[]; max?: number; size?: number }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className="inline-flex items-center">
      {shown.map((p, i) => (
        <span key={p.id} className="rounded-full ring-2 ring-surface" style={{ marginLeft: i ? -8 : 0 }} title={`@${p.handle}`}>
          <Avatar person={p} size={size} />
        </span>
      ))}
      {rest > 0 && <span className="label-medium muted ml-1">+{rest}</span>}
    </span>
  );
}
