import { deriveMid } from "./tint";

interface Input {
	pixels: Uint8ClampedArray;
	w: number;
	h: number;
	dr: number;
	dg: number;
	db: number;
	lr: number;
	lg: number;
	lb: number;
	cellW: number;
	cellH: number;
	gamma: number;
	rotation: number;
	mode: "halftone" | "tinted";
	/** Mid stop of the tinted gradient; derived from the light color when null. */
	mid: [number, number, number] | null;
	/** Optional second image (same size), mixed in luminance before the effect. */
	overlay: Uint8ClampedArray | null;
	overlayOpacity: number;
	overlayGamma: number;
	/** Tinted mode: how much the screen gaps darken the image (0–1). */
	patternStrength: number;
}

/** Opacity of the screen pattern in tinted mode. */
const SCREEN_OPACITY = 0.452;
/** Boost of the screen bars (the PSD's adjustment layers push them up). */
const SCREEN_GAIN = 1.122;
/** How much the black gaps of the screen darken the photo. */
const SCREEN_GAP_DARKEN = 0.061;
/** Extra lightening of the bars, so they still read on light areas. */
const SCREEN_GLINT = 0.15;
/** Position of the saturated mid stop in the tinted gradient. */
const TINT_MID = 0.641;

/**
 * Screen tile used in tinted mode: three vertical bars of different
 * intensities on black, brighter on their top half, like the sub-pixels of a
 * screen. Coordinates are in [0, 1) of the tile; returns a luminance in [0, 1].
 */
function screenTile(px: number, py: number): number {
	const x = px * 100;
	const y = py * 100;
	if (y < 10 || y >= 90) return 0;
	const top = y < 50;
	if (x >= 5.5 && x < 31.5) return top ? 0.149 : 0.074;
	if (x >= 36.8 && x < 63.2) return top ? 0.502 : 0.247;
	if (x >= 68.5 && x < 95.5) return top ? 0.275 : 0.137;
	return 0;
}

const SUBSAMPLES = [
	[0.25, 0.25],
	[0.75, 0.25],
	[0.25, 0.75],
	[0.75, 0.75],
] as const;

/** Screen value at a pixel, 2×2 supersampled to soften the rotated tile edges. */
function screen(x: number, y: number, cosA: number, sinA: number, cellW: number, cellH: number) {
	let sum = 0;
	for (const [ox, oy] of SUBSAMPLES) {
		const u = (x + ox) * cosA + (y + oy) * sinA;
		const v = -(x + ox) * sinA + (y + oy) * cosA;
		sum += screenTile(
			(((u % cellW) + cellW) % cellW) / cellW,
			(((v % cellH) + cellH) % cellH) / cellH,
		);
	}
	return sum / SUBSAMPLES.length;
}

self.onmessage = ({ data }: MessageEvent<Input>) => {
	const {
		pixels,
		w,
		h,
		dr,
		dg,
		db,
		lr,
		lg,
		lb,
		cellW,
		cellH,
		gamma,
		rotation,
		mode,
		mid,
		overlay,
		overlayOpacity,
		overlayGamma,
		patternStrength,
	} = data;
	/** Luminance after gamma, mixed with the overlay's when there is one. */
	const mixOverlay = (g: number, i: number) => {
		if (!overlay) return g;
		const o = (0.299 * overlay[i] + 0.587 * overlay[i + 1] + 0.114 * overlay[i + 2]) / 255;
		return g * (1 - overlayOpacity) + o ** overlayGamma * overlayOpacity;
	};
	const out = new Uint8ClampedArray(w * h * 4);
	const theta = (rotation * Math.PI) / 180;
	const cosA = Math.cos(theta);
	const sinA = Math.sin(theta);
	// Tinted gradient: dark → mid → light, like a Photoshop "colorize" where
	// mid-tones carry the most color.
	const [mr, mg, mb] = mid ?? deriveMid(lr, lg, lb);

	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			if (mode === "tinted") {
				// Rec. 601 luma: closest to Photoshop's grayscale for this effect.
				const g = mixOverlay(
					((0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) / 255) ** gamma,
					i,
				);
				// Screen pattern in "lighter color" blend: it only lightens where it is
				// brighter than the photo, so its bars show in the dark areas and
				// shrink away in the light ones. Then mapped onto the color gradient.
				// Photoshop pattern angles turn counterclockwise, hence -sin.
				const p = screen(x, y, cosA, -sinA, cellW, cellH);
				// Pattern strength k: brighter, more opaque bars (k) and darker gaps (k/3),
				// for screens laid in hard light. k = 0 keeps the original look.
				const k = patternStrength;
				const bars = Math.min(1, p * SCREEN_GAIN * (1 + k));
				const lit = g + (SCREEN_OPACITY + k * (1 - SCREEN_OPACITY)) * Math.max(0, bars - g);
				// Gaps (no bar) darken the dark areas a little so the mesh shows like in
				// the PSD; the bars keep a slight glint on light areas.
				const gap = 1 - Math.min(1, bars * 3);
				// Only the brightest bar (top half of the middle one) glints.
				const glint = Math.min(1, Math.max(0, (p - 0.3) / 0.2));
				const t0 =
					Math.min(1, lit * (1 - SCREEN_GAP_DARKEN * gap * (1 - g)) + SCREEN_GLINT * glint) *
					(1 - (k / 3) * (1 - Math.min(1, p * 2)));
				if (t0 < TINT_MID) {
					const t = t0 / TINT_MID;
					out[i] = dr + (mr - dr) * t;
					out[i + 1] = dg + (mg - dg) * t;
					out[i + 2] = db + (mb - db) * t;
				} else {
					const t = (t0 - TINT_MID) / (1 - TINT_MID);
					out[i] = mr + (lr - mr) * t;
					out[i + 1] = mg + (lg - mg) * t;
					out[i + 2] = mb + (lb - mb) * t;
				}
			} else {
				const g = mixOverlay(
					((0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255) ** gamma,
					i,
				);
				const u = x * cosA + y * sinA;
				const v = -x * sinA + y * cosA;
				const cellCol = Math.floor(u / cellW);
				const stagger = (((cellCol % 2) + 2) % 2) * (cellH / 2);
				const uPhase = (((u % cellW) + cellW) % cellW) / cellW;
				const vPhase = ((((v + stagger) % cellH) + cellH) % cellH) / cellH;
				const threshold = Math.max(Math.abs(uPhase - 0.5) * 2, Math.abs(vPhase - 0.5) * 2);
				const on = g > threshold;
				out[i] = on ? lr : dr;
				out[i + 1] = on ? lg : dg;
				out[i + 2] = on ? lb : db;
			}
			out[i + 3] = 255;
		}
	}

	postMessage(out, { transfer: [out.buffer] });
};
