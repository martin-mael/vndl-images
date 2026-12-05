import { POSTER_H, POSTER_W } from "./types";

// All coordinates in logical poster pixels (1080 x 1920), measured on the
// reference Photoshop file ("Story La Zone.psd"). Text positions are given as
// baselines so the canvas export and the DOM preview land on the same pixels.

/** Rubik vertical metrics (hhea), in em. Used to place DOM text on a baseline. */
export const FONT_ASCENT = 0.935;
export const FONT_DESCENT = 0.25;

/**
 * Photoshop character style: size in px, horizontal/vertical stretch,
 * tracking in em (Photoshop tracking / 1000) and layer opacity.
 */
export type TextStyle = {
	size: number;
	scaleX: number;
	scaleY: number;
	tracking: number;
	opacity: number;
};

const TRACKING = -0.025;

function style(size: number, scaleX: number, scaleY: number, opacity: number): TextStyle {
	return { size, scaleX, scaleY, tracking: TRACKING, opacity };
}

/**
 * "Lueur externe" of the header and time column texts: a dark halo with 49%
 * noise in Photoshop, which reads as a grainy, pixelated shadow.
 */
export const GLOW = {
	/** RGB of the halo. */
	color: [12, 3, 8] as const,
	/** Max opacity of the halo. */
	opacity: 0.64,
	/** Canvas shadowBlur used to spread the halo around the glyphs. */
	blur: 115,
	/** Boost applied to the blurred coverage before the noise. */
	gain: 4.2,
	/** Photoshop "Bruit": share of each pixel's opacity that is random. */
	noise: 0.6,
};

/**
 * Relief of the area outside the frame (the PSD's "bordure" layer effects):
 * an inverted satin (vertical offset) and a bevel lit from the top.
 */
export const RELIEF = {
	satinOpacity: 0.319,
	satinDistance: 40,
	satinSize: 40,
	/** Extra light along horizontal edges with empty space below them. */
	satinAsym: 0.09,
	/** Extra light along horizontal edges with empty space above them (poster top, text block top). */
	satinAsymAbove: 0.369,
	bevelSize: 4,
	bevelDepth: 4.306,
	bevelAltitude: 30,
	highlight: 0.393,
	shadow: 0.884,
};

/**
 * Tone ramp of the texts and logo (see drawToned): lightness at which the
 * saturated mid tone sits, and how much darker than the light color it is.
 */
export const TEXT_TONE = { mid: 0.51, midDarken: 0.86 };

const FRAME = { x: 39, y: 257, w: 1002, h: 1560 };
const TEXT_BLOCK = { x: 389, y: 392, w: 582, h: 1114 };

export const LAYOUT = {
	title: {
		x: 52,
		baseline: 225,
		style: style(75, 1, 1.4086, 0.85),
	},
	badge: {
		/** Gap between the end of the title and the badge. */
		gap: 21,
		baseline: 170,
		style: style(42.6, 0.8805, 1.2402, 0.85),
		strokeWidth: 3,
		shadow: { color: "rgba(31, 9, 24, 0.64)", dx: -2.35, dy: 3.24, blur: 2 },
	},
	issue: {
		xRight: 1034,
		baseline: 227,
		// Calibrated on the PSD glyph bounds (the stored transform does not map 1:1).
		style: style(75, 0.902, 1.313, 0.85),
	},
	frame: {
		...FRAME,
		radiusBottom: 42,
	},
	timeCol: {
		/** The times are left-aligned in the PSD. */
		timeX: 129.8,
		dayCenterX: 221,
		// Calibrated on the PSD glyph bounds (the stored transform does not map 1:1).
		day: { baseline: 443, style: style(75, 0.679, 0.955, 0.91) },
		start: { baseline: 518, style: style(60, 1, 1, 0.9) },
		end: { baseline: 1506, style: style(60, 1, 1, 0.9) },
	},
	arrow: {
		x: 222.5,
		yTop: 545,
		yTip: 1417,
		lineWidth: 9.5,
		headW: 36,
		headH: 114,
		/** Depth of the notch at the back of the arrow head. */
		headNotch: 23,
	},
	textBlock: {
		...TEXT_BLOCK,
		/**
		 * Without a text-block image, the block shows the background image (like
		 * the outside of the frame), multiplied by the fill at this opacity.
		 */
		fillOpacity: 0,
		padLeft: 49,
		padRight: 38,
		/** Baseline of the first line of the top text, from the block top. */
		firstBaseline: 98,
		/** Baseline of the last line of the bottom text, from the block bottom. */
		lastBaselineFromBottom: 80,
		lineHeight: 72,
		style: style(60, 1, 1, 0.71),
	},
	logo: {
		xCenter: 689,
		yTop: 1524,
		w: 420,
		h: 100,
		opacity: 0.75,
	},
};

export { POSTER_H, POSTER_W };
