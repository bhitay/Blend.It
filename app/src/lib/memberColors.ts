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

/** The member's chosen color, or a default by join order (owner blue, next pink, …). */
export function colorOf(members: MemberLike[], userId: string): string {
  const i = members.findIndex((m) => m.user_id === userId);
  const chosen = i >= 0 ? members[i].color : null;
  if (chosen) return chosen;
  // Skip palette entries already chosen by others, so defaults don't clash.
  const taken = new Set(members.map((m) => m.color?.toUpperCase()).filter(Boolean));
  const free = PALETTE.filter((p) => !taken.has(p.hex));
  const order = members.filter((m) => !m.color).findIndex((m) => m.user_id === userId);
  return (free[Math.max(0, order) % free.length] ?? PALETTE[0]).hex;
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
