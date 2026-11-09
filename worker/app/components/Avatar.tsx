import type { Person } from "../lib/types";

export function Avatar({ person, size = 32, className = "" }: { person: Pick<Person, "display_name" | "avatar" | "handle">; size?: number; className?: string }) {
  const initial = (person.display_name || person.handle || "?").trim().charAt(0).toLowerCase();
  return person.avatar ? (
    // A sign-in provider's photo is an outside image, so it loads without a referrer (plans/29).
    <img src={person.avatar} alt="" referrerPolicy="no-referrer" width={size} height={size} className={`rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
  ) : (
    // Without a photo: the brand green, full, with the initial in white in the name's italic (plans/11).
    <span className={`avatar-initial inline-grid place-items-center rounded-full ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden>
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
