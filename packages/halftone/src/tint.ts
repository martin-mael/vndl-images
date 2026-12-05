/** How far the derived mid stop pushes the light color away from gray. */
export const TINT_SATURATION = 3.487;

/**
 * Default mid stop of the tinted gradient: the light color pushed away from
 * gray, like a Photoshop "colorize" where mid-tones carry the most color.
 */
export function deriveMid(lr: number, lg: number, lb: number): [number, number, number] {
	const lMax = Math.max(lr, lg, lb);
	const sat = (c: number) => Math.max(0, Math.min(255, lMax + (c - lMax) * TINT_SATURATION));
	return [sat(lr), sat(lg), sat(lb)];
}

/** Hex version of {@link deriveMid}, for color pickers. */
export function deriveMidColor(light: string): string {
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(light);
	if (!m) return light;
	const [r, g, b] = deriveMid(
		Number.parseInt(m[1], 16),
		Number.parseInt(m[2], 16),
		Number.parseInt(m[3], 16),
	);
	const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
	return `#${hex(r)}${hex(g)}${hex(b)}`;
}
