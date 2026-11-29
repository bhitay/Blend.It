// Member colors: each family member's accounts are marked with their color; joint
// accounts with a blend of everyone's. Pure functions (unit-tested).

/** Distinct, readable on white, and calm next to the app's teal. */
export const PALETTE = [
  { hex: '#2563EB', name: 'כחול' },
  { hex: '#DB2777', name: 'ורוד' },
  { hex: '#7C3AED', name: 'סגול' },
  { hex: '#EA580C', name: 'כתום' },
  { hex: '#16A34A', name: 'ירוק' },
  { hex: '#0891B2', name: 'טורקיז' },
  { hex: '#D97706', name: 'ענבר' },
  { hex: '#DC2626', name: 'אדום' },
] as const;

type MemberLike = { user_id: string; color: string | null };

/**
 * The member's chosen color, or their default: a fixed color by join order (first blue,
 * second pink, …). A default stays put when someone else changes color; it moves to the
 * next palette color only if someone actually chose that same color.
 */
export function colorOf(members: MemberLike[], userId: string): string {
  return assignColors(members).get(userId) ?? PALETTE[0].hex;
}

function assignColors(members: MemberLike[]): Map<string, string> {
  // Chosen colors, first come first served by join order. If two members chose the same
  // color, the later one is treated as not having chosen, and gets a default.
  const chosen = new Map<string, string>();
  const used = new Set<string>();
  for (const m of members) {
    const c = m.color?.toUpperCase();
    if (c && !used.has(c)) {
      chosen.set(m.user_id, c);
      used.add(c);
    }
  }
  const out = new Map<string, string>();
  members.forEach((m, i) => {
    const c = chosen.get(m.user_id);
    if (c) return void out.set(m.user_id, c);
    for (let k = 0; k < PALETTE.length; k++) {
      const hex = PALETTE[(i + k) % PALETTE.length].hex;
      if (!used.has(hex)) {
        used.add(hex);
        return void out.set(m.user_id, hex);
      }
    }
    out.set(m.user_id, PALETTE[i % PALETTE.length].hex);
  });
  return out;
}

/** Who else shows each color (for marking taken colors in the picker). */
export function takenBy<M extends MemberLike>(members: M[], exceptUserId: string): Map<string, M> {
  const out = new Map<string, M>();
  for (const m of members) if (m.user_id !== exceptUserId) out.set(colorOf(members, m.user_id), m);
  return out;
}

/** Colors for an account owner: one color, or everyone's for a joint account (null owner). */
export function ownerColors(members: MemberLike[], ownerUserId: string | null): string[] {
  if (ownerUserId && members.some((m) => m.user_id === ownerUserId)) return [colorOf(members, ownerUserId)];
  if (!ownerUserId) return members.map((m) => colorOf(members, m.user_id));
  return ['#98A2B3']; // former member
}

/** A soft tint of a color for backgrounds ("#2563EB" + 10% → "#2563EB1A"). */
export function tint(hex: string, alpha = 0.1): string {
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0').toUpperCase();
}
