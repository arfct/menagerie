import type { Person } from "../lib/types";

export function Avatar({ person, size = 32, className = "" }: { person: Pick<Person, "display_name" | "avatar" | "handle">; size?: number; className?: string }) {
  const initial = (person.display_name || person.handle || "?").trim().charAt(0).toLowerCase();
  return person.avatar ? (
    // A sign-in provider's photo is an outside image, so it loads without a referrer (plans/29).
    <img src={person.avatar} alt="" referrerPolicy="no-referrer" width={size} height={size} className={`flex-none rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
  ) : (
    // Without a photo: the brand green, full, with the initial in white in the name's italic (plans/11).
    <span className={`avatar-initial inline-grid flex-none place-items-center rounded-full ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }} aria-hidden>
      {initial}
    </span>
  );
}

/**
 * People as a stack: every picture its own size, never squeezed, each lapping the last by the same 8 pixels,
 * and a chip of the same size for the rest. On a narrow screen (under 480 pixels) only `narrowMax` show.
 */
export function AvatarGroup({ people, max = 4, narrowMax = 2, size = 28 }: { people: Pick<Person, "display_name" | "avatar" | "handle" | "id">[]; max?: number; narrowMax?: number; size?: number }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const narrowRest = people.length - Math.min(narrowMax, people.length);
  const chip = { width: size, height: size };
  return (
    <span className="avatar-group">
      {shown.map((p, i) => (
        <span key={p.id} className={`avatar-group-item${i >= narrowMax ? " avatar-wide-only" : ""}`} title={`@${p.handle}`}>
          <Avatar person={p} size={size} />
        </span>
      ))}
      {rest > 0 && <span className="avatar-group-item avatar-more avatar-wide-only" style={chip}>+{rest}</span>}
      {narrowRest > 0 && <span className="avatar-group-item avatar-more avatar-narrow-only" style={chip}>+{narrowRest}</span>}
    </span>
  );
}
