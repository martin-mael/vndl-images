import { deriveMid } from "@vandale/halftone";
import {
	FONT_ASCENT,
	FONT_DESCENT,
	GLOW,
	LAYOUT,
	POSTER_H,
	POSTER_W,
	RELIEF,
	TEXT_TONE,
	type TextStyle,
} from "./layout";
import type { PosterColors } from "./types";

const FONT_STACK = '"Rubik", sans-serif';
const FONT_WEIGHT_STYLE = "italic 900";

/** Distance from the top of a line box to its baseline, for a given line height. */
export function baselineOffset(lineHeight: number, size: number) {
	return (lineHeight - (FONT_ASCENT + FONT_DESCENT) * size) / 2 + FONT_ASCENT * size;
}

function setFont(ctx: CanvasRenderingContext2D, st: TextStyle) {
	ctx.font = `${FONT_WEIGHT_STYLE} ${st.size}px ${FONT_STACK}`;
	// Photoshop tracking. Not supported by every canvas implementation; harmless if ignored.
	(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
		`${st.tracking * st.size}px`;
}

type Shadow = { color: string; blur: number; dx?: number; dy?: number };

function applyShadow(ctx: CanvasRenderingContext2D, shadow: Shadow | null) {
	ctx.shadowColor = shadow ? shadow.color : "transparent";
	ctx.shadowBlur = shadow ? shadow.blur : 0;
	ctx.shadowOffsetX = shadow?.dx ?? 0;
	ctx.shadowOffsetY = shadow?.dy ?? 0;
}

/** Draws a single line of text on a baseline, with Photoshop-like stretch, tracking and opacity. */
function drawStyledText(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	baseline: number,
	st: TextStyle,
	align: CanvasTextAlign,
	color: string,
	opacity = st.opacity,
) {
	ctx.save();
	setFont(ctx, st);
	ctx.globalAlpha = opacity;
	ctx.fillStyle = color;
	ctx.textAlign = align;
	ctx.textBaseline = "alphabetic";
	ctx.translate(x, baseline);
	ctx.scale(st.scaleX, st.scaleY);
	ctx.fillText(text, 0, 0);
	ctx.restore();
}

/** Wraps text to a width, keeping the user's explicit line breaks. */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split("\n")) {
		const words = paragraph.split(/\s+/).filter(Boolean);
		if (words.length === 0) {
			lines.push("");
			continue;
		}
		let line = "";
		for (const word of words) {
			const test = line ? `${line} ${word}` : word;
			if (ctx.measureText(test).width > maxWidth && line) {
				lines.push(line);
				line = word;
			} else {
				line = test;
			}
		}
		lines.push(line);
	}
	return lines;
}

function drawArrow(ctx: CanvasRenderingContext2D, color: string) {
	const a = LAYOUT.arrow;
	const headBack = a.yTip - a.headH;
	ctx.save();
	ctx.fillStyle = color;
	ctx.fillRect(a.x - a.lineWidth / 2, a.yTop, a.lineWidth, headBack + a.headNotch - a.yTop);
	ctx.beginPath();
	ctx.moveTo(a.x, a.yTip);
	ctx.lineTo(a.x - a.headW / 2, headBack);
	ctx.lineTo(a.x, headBack + a.headNotch);
	ctx.lineTo(a.x + a.headW / 2, headBack);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

function drawImageCover(
	ctx: CanvasRenderingContext2D,
	img: CanvasImageSource,
	srcW: number,
	srcH: number,
	dx: number,
	dy: number,
	dw: number,
	dh: number,
) {
	if (!srcW || !srcH) return;
	const sRatio = srcW / srcH;
	const dRatio = dw / dh;
	let sx = 0;
	let sy = 0;
	let sWidth = srcW;
	let sHeight = srcH;
	if (sRatio > dRatio) {
		sWidth = srcH * dRatio;
		sx = (srcW - sWidth) / 2;
	} else {
		sHeight = srcW / dRatio;
		sy = (srcH - sHeight) / 2;
	}
	ctx.drawImage(img, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
}

function pathRoundedBottom(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x + w, y);
	ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
	ctx.arcTo(x, y + h, x, y + h - r, r);
	ctx.closePath();
}

function loadSvg(url: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = reject;
		img.src = url;
	});
}

async function ensureFonts() {
	if (typeof document === "undefined") return;
	try {
		await document.fonts.load(`${FONT_WEIGHT_STYLE} 60px Rubik`);
	} catch {
		// no-op
	}
}

export type ExportArgs = {
	backgroundCanvas: HTMLCanvasElement | null;
	frameCanvas: HTMLCanvasElement | null;
	textBlockCanvas: HTMLCanvasElement | null;
	/** Solid fill used behind the whole poster when no background image is uploaded. */
	backgroundFill: string;
	/** Fill laid over the frame inside the text block when no text-block image is uploaded. */
	textBlockFill: string;
	logoUrl: string;
	title: string;
	badge: string;
	issue: string;
	day: string;
	timeStart: string;
	timeEnd: string;
	topText: string;
	bottomText: string;
	colors: PosterColors;
};

function drawBadgeShape(
	ctx: CanvasRenderingContext2D,
	text: string,
	x: number,
	fill: string,
	stroke: string,
	shadow: Shadow | null,
) {
	const b = LAYOUT.badge;
	const st = b.style;
	ctx.save();
	setFont(ctx, st);
	ctx.textAlign = "left";
	ctx.textBaseline = "alphabetic";
	ctx.translate(x, b.baseline);
	ctx.scale(st.scaleX, st.scaleY);
	ctx.lineJoin = "round";
	// Outside stroke: a centered stroke twice as wide, covered by the fill.
	ctx.lineWidth = (b.strokeWidth * 2) / Math.max(st.scaleX, st.scaleY);
	ctx.strokeStyle = stroke;
	if (shadow) applyShadow(ctx, shadow);
	ctx.strokeText(text, 0, 0);
	if (shadow) applyShadow(ctx, null);
	ctx.fillStyle = fill;
	ctx.fillText(text, 0, 0);
	ctx.restore();
}

/** The badge fill is a lighter tint of the text color (as in the PSD). */
export function badgeFill(textColor: string) {
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(textColor);
	if (!m) return textColor;
	const mix = (h: string) =>
		Math.round(Number.parseInt(h, 16) + (255 - Number.parseInt(h, 16)) * 0.6);
	return `rgb(${mix(m[1])}, ${mix(m[2])}, ${mix(m[3])})`;
}

function badgeX(ctx: CanvasRenderingContext2D, title: string) {
	const t = LAYOUT.title;
	ctx.save();
	setFont(ctx, t.style);
	const w = ctx.measureText(title).width * t.style.scaleX;
	ctx.restore();
	return t.x + w + LAYOUT.badge.gap;
}

/**
 * The badge is drawn on its own layer then composited with the layer opacity,
 * like Photoshop: the drop shadow stays under the opaque fill instead of
 * showing through it.
 */
function drawBadge(
	ctx: CanvasRenderingContext2D,
	text: string,
	title: string,
	fill: string,
	stroke: string,
) {
	const layer = document.createElement("canvas");
	layer.width = POSTER_W;
	layer.height = POSTER_H;
	const lctx = layer.getContext("2d");
	if (!lctx) return;
	drawBadgeShape(lctx, text, badgeX(lctx, title), badgeFill(fill), stroke, LAYOUT.badge.shadow);
	ctx.save();
	ctx.globalAlpha = LAYOUT.badge.style.opacity;
	ctx.drawImage(layer, 0, 0);
	ctx.restore();
}

export type GlowTexts = {
	title: string;
	badge: string;
	issue: string;
	day: string;
	timeStart: string;
	timeEnd: string;
};

/** Draws every glowing text as an opaque white shape, shifted by dx. */
function drawGlowShapes(ctx: CanvasRenderingContext2D, t: GlowTexts, dx: number) {
	const L = LAYOUT;
	const white = "#ffffff";
	const title = t.title.toUpperCase();
	drawStyledText(ctx, title, L.title.x + dx, L.title.baseline, L.title.style, "left", white, 1);
	if (t.badge.trim()) {
		drawBadgeShape(ctx, t.badge.toUpperCase(), badgeX(ctx, title) + dx, white, white, null);
	}
	drawStyledText(
		ctx,
		t.issue.toUpperCase(),
		L.issue.xRight + dx,
		L.issue.baseline,
		L.issue.style,
		"right",
		white,
		1,
	);
	const tc = L.timeCol;
	drawStyledText(
		ctx,
		t.day.toUpperCase(),
		tc.dayCenterX + dx,
		tc.day.baseline,
		tc.day.style,
		"center",
		white,
		1,
	);
	drawStyledText(
		ctx,
		t.timeStart,
		tc.timeX + dx,
		tc.start.baseline,
		tc.start.style,
		"left",
		white,
		1,
	);
	drawStyledText(ctx, t.timeEnd, tc.timeX + dx, tc.end.baseline, tc.end.style, "left", white, 1);
}

/** Deterministic per-pixel noise in [0, 1), so preview and export get the same grain. */
function pixelNoise(n: number) {
	let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/**
 * Renders the grainy dark halo behind the header and time column texts into
 * `canvas` (poster size, transparent elsewhere). Used by the export and by the
 * editor preview.
 */
export function renderGlow(canvas: HTMLCanvasElement, texts: GlowTexts) {
	canvas.width = POSTER_W;
	canvas.height = POSTER_H;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return;
	ctx.clearRect(0, 0, POSTER_W, POSTER_H);

	// Blurred coverage: draw the shapes off-canvas and keep only their shadow.
	const off = POSTER_W * 2;
	ctx.save();
	applyShadow(ctx, { color: "#ffffff", blur: GLOW.blur, dx: off });
	drawGlowShapes(ctx, texts, -off);
	ctx.restore();

	const img = ctx.getImageData(0, 0, POSTER_W, POSTER_H);
	const d = img.data;
	const [r, g, b] = GLOW.color;
	for (let p = 0, i = 0; i < d.length; p++, i += 4) {
		const a = d[i + 3];
		if (a === 0) continue;
		const cover = Math.min(1, (a / 255) * GLOW.gain);
		// Noise: part of the halo is dithered into fully dark / clear pixels.
		const dithered = pixelNoise(p) < cover ? 1 : 0;
		const alpha = cover * (1 - GLOW.noise) + dithered * GLOW.noise;
		d[i] = r;
		d[i + 1] = g;
		d[i + 2] = b;
		d[i + 3] = alpha * GLOW.opacity * 255;
	}
	// The halo stays under the glyphs: like in Photoshop, the semi-transparent
	// text lets a little of it through.
	ctx.putImageData(img, 0, 0);
}

export type BaseArgs = {
	backgroundCanvas: HTMLCanvasElement | null;
	frameCanvas: HTMLCanvasElement | null;
	backgroundFill: string;
};

/** Background fill, background image and frame image: everything under the texts. */
function drawPosterBase(ctx: CanvasRenderingContext2D, args: BaseArgs) {
	// 1. Solid poster background (only visible if no background halftone)
	ctx.fillStyle = args.backgroundFill;
	ctx.fillRect(0, 0, POSTER_W, POSTER_H);

	// 2. Background halftone
	if (args.backgroundCanvas) {
		drawImageCover(
			ctx,
			args.backgroundCanvas,
			args.backgroundCanvas.width,
			args.backgroundCanvas.height,
			0,
			0,
			POSTER_W,
			POSTER_H,
		);
	}

	// 3. Frame halftone (square top, rounded bottom, no stroke). The image is
	// framed like the background (cover over the whole poster) and only shows
	// through the frame, so the same photo lines up with the background.
	const fr = LAYOUT.frame;
	if (args.frameCanvas) {
		ctx.save();
		pathRoundedBottom(ctx, fr.x, fr.y, fr.w, fr.h, fr.radiusBottom);
		ctx.clip();
		drawImageCover(
			ctx,
			args.frameCanvas,
			args.frameCanvas.width,
			args.frameCanvas.height,
			0,
			0,
			POSTER_W,
			POSTER_H,
		);
		ctx.restore();
	}
}

/**
 * Renders the text block backdrop (when it has no image of its own) into
 * `canvas`, sized to the block: the background (fill + image, not the frame)
 * multiplied by the block fill, like the PSD where the block and the outside
 * of the frame share the same treatment. Shared by the export and the preview.
 */
export function renderTextBlockBackdrop(
	canvas: HTMLCanvasElement,
	args: BaseArgs & { textBlockFill: string },
) {
	const box = LAYOUT.textBlock;
	const poster = document.createElement("canvas");
	poster.width = POSTER_W;
	poster.height = POSTER_H;
	const pctx = poster.getContext("2d");
	canvas.width = box.w;
	canvas.height = box.h;
	const ctx = canvas.getContext("2d");
	if (!pctx || !ctx) return;
	drawPosterBase(pctx, { ...args, frameCanvas: null });
	ctx.drawImage(poster, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
	ctx.globalAlpha = box.fillOpacity;
	ctx.globalCompositeOperation = "multiply";
	ctx.fillStyle = args.textBlockFill;
	ctx.fillRect(0, 0, box.w, box.h);
}

function parseHexColor(color: string): [number, number, number] {
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(color);
	if (!m) return [0, 0, 0];
	return [Number.parseInt(m[1], 16), Number.parseInt(m[2], 16), Number.parseInt(m[3], 16)];
}

/**
 * Tone ramp of a text color, like Photoshop colorizing white text drawn at a
 * given opacity: lightness 1 gives the color itself, lower lightness goes
 * through a saturated, darker mid tone, then to black.
 */
function toneRamp(color: string) {
	const light = parseHexColor(color);
	const mid = deriveMid(light[0], light[1], light[2]).map((c) => c * TEXT_TONE.midDarken);
	return (l: number): [number, number, number] => {
		if (l >= TEXT_TONE.mid) {
			const t = (l - TEXT_TONE.mid) / (1 - TEXT_TONE.mid);
			return [0, 1, 2].map((c) => mid[c] + (light[c] - mid[c]) * t) as [number, number, number];
		}
		const t = l / TEXT_TONE.mid;
		return [mid[0] * t, mid[1] * t, mid[2] * t];
	};
}

/**
 * Draws a shape (text, logo) as Photoshop would render a white layer at
 * `opacity` followed by a colorize: each pixel's lightness mixes the layer
 * with the luminance of what is under it, then goes through the color's tone
 * ramp. Lower opacity gives a more saturated color and lets the texture under
 * the shape show through.
 */
function drawToned(
	ctx: CanvasRenderingContext2D,
	opacity: number,
	color: string,
	drawMask: (mask: CanvasRenderingContext2D) => void,
) {
	const mask = document.createElement("canvas");
	mask.width = POSTER_W;
	mask.height = POSTER_H;
	const mctx = mask.getContext("2d", { willReadFrequently: true });
	if (!mctx) return;
	mctx.fillStyle = "#ffffff";
	drawMask(mctx);
	const m = mctx.getImageData(0, 0, POSTER_W, POSTER_H).data;
	const img = ctx.getImageData(0, 0, POSTER_W, POSTER_H);
	const d = img.data;
	const ramp = toneRamp(color);
	for (let i = 0; i < d.length; i += 4) {
		const a = m[i + 3] / 255;
		if (a === 0) continue;
		const under = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
		const [r, g, b] = ramp(opacity + (1 - opacity) * under);
		d[i] += (r - d[i]) * a;
		d[i + 1] += (g - d[i + 1]) * a;
		d[i + 2] += (b - d[i + 2]) * a;
	}
	ctx.putImageData(img, 0, 0);
}

/** Separable blur approximating a gaussian (three box passes), in place. */
function blurField(src: Float32Array, w: number, h: number, sigma: number) {
	const r = Math.max(1, Math.round(Math.sqrt((12 * sigma * sigma) / 3 + 1) / 2));
	const tmp = new Float32Array(src.length);
	const pass = (from: Float32Array, to: Float32Array, horizontal: boolean) => {
		const len = horizontal ? w : h;
		const lines = horizontal ? h : w;
		const step = horizontal ? 1 : w;
		const inv = 1 / (2 * r + 1);
		for (let l = 0; l < lines; l++) {
			const start = horizontal ? l * w : l;
			let acc = 0;
			// Zero outside the poster: like Photoshop, the canvas edge is an edge of
			// the shape for the layer effects.
			const at = (k: number) => (k < 0 || k >= len ? 0 : from[start + k * step]);
			for (let k = -r; k <= r; k++) acc += at(k);
			for (let k = 0; k < len; k++) {
				to[start + k * step] = acc * inv;
				acc += at(k + r + 1) - at(k - r);
			}
		}
	};
	for (let i = 0; i < 3; i++) {
		pass(src, tmp, true);
		pass(tmp, src, false);
	}
	return src;
}

type ReliefMaps = { mask: Float32Array; satin: Float32Array; shade: Float32Array };
const reliefCache = new Map<boolean, ReliefMaps>();

/** Precomputes the relief of the outside-of-frame area (depends on the layout only). */
function reliefMaps(includeTextBlock: boolean): ReliefMaps {
	const cached = reliefCache.get(includeTextBlock);
	if (cached) return cached;
	const w = POSTER_W;
	const h = POSTER_H;
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const ctx = c.getContext("2d", { willReadFrequently: true });
	const mask = new Float32Array(w * h);
	if (ctx) {
		ctx.fillStyle = "#fff";
		ctx.fillRect(0, 0, w, h);
		const fr = LAYOUT.frame;
		ctx.globalCompositeOperation = "destination-out";
		pathRoundedBottom(ctx, fr.x, fr.y, fr.w, fr.h, fr.radiusBottom);
		ctx.fill();
		ctx.globalCompositeOperation = "source-over";
		if (includeTextBlock) {
			const b = LAYOUT.textBlock;
			ctx.fillRect(b.x, b.y, b.w, b.h);
		}
		const d = ctx.getImageData(0, 0, w, h).data;
		for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] / 255;
	}
	const R = RELIEF;
	const dist = R.satinDistance;
	const at = (y: number, x: number) => (y < 0 || y >= h ? 0 : mask[y * w + x]);
	// Satin: difference of the shape shifted up and down, blurred.
	const diff = new Float32Array(w * h);
	const signed = new Float32Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const up = at(y - dist, x);
			const dn = at(y + dist, x);
			diff[y * w + x] = Math.abs(up - dn);
			signed[y * w + x] = dn - up;
		}
	}
	blurField(diff, w, h, R.satinSize / 2);
	blurField(signed, w, h, R.satinSize / 2);
	const satin = new Float32Array(w * h);
	for (let i = 0; i < satin.length; i++) {
		satin[i] =
			R.satinOpacity * (1 - Math.min(1, diff[i])) -
			R.satinAsym * Math.min(1, Math.max(0, -signed[i])) -
			R.satinAsymAbove * Math.min(1, Math.max(0, signed[i]));
	}
	// Bevel: light from the top at the given altitude, on the blurred shape.
	const height = blurField(Float32Array.from(mask), w, h, R.bevelSize / 2);
	const shade = new Float32Array(w * h);
	const alt = (R.bevelAltitude * Math.PI) / 180;
	const ly = -Math.cos(alt);
	const lz = Math.sin(alt);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			const hx = (xx: number) => (xx < 0 || xx >= w ? 0 : height[y * w + xx]);
			const hy = (yy: number) => (yy < 0 || yy >= h ? 0 : height[yy * w + x]);
			const gx = (hx(x + 1) - hx(x - 1)) / 2;
			const gy = (hy(y + 1) - hy(y - 1)) / 2;
			const nx = -gx * R.bevelDepth;
			const ny = -gy * R.bevelDepth;
			const n = Math.sqrt(nx * nx + ny * ny + 1);
			shade[i] = (ny * ly + lz) / n - lz;
		}
	}
	const maps = { mask, satin, shade };
	reliefCache.set(includeTextBlock, maps);
	return maps;
}

/**
 * Photoshop-like satin + bevel on the area outside the frame (the PSD's
 * "bordure" layer): darker inside, lighter along the horizontal edges, a
 * light rim on edges facing up and a dark one on edges facing down.
 */
function applyRelief(ctx: CanvasRenderingContext2D, includeTextBlock: boolean) {
	const { mask, satin, shade } = reliefMaps(includeTextBlock);
	const img = ctx.getImageData(0, 0, POSTER_W, POSTER_H);
	const d = img.data;
	const R = RELIEF;
	for (let i = 0, p = 0; p < mask.length; p++, i += 4) {
		const m = mask[p];
		if (m === 0) continue;
		const k = 1 - satin[p];
		const hi = Math.min(1, Math.max(0, shade[p]) * R.highlight);
		const lo = Math.min(1, Math.max(0, -shade[p]) * R.shadow);
		// Highlight: "screen" on the luminance only, so the rim gets lighter but
		// keeps its hue (Photoshop applies it before the colorize).
		const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
		const lk = l * k;
		const lit = 1 - (1 - lk) * (1 - hi);
		const gain = lk > 0 ? (lit / lk) * k * (1 - lo) : k * (1 - lo);
		for (let c = 0; c < 3; c++) {
			const v = Math.min(255, d[i + c] * gain);
			d[i + c] += (v - d[i + c]) * m;
		}
	}
	ctx.putImageData(img, 0, 0);
}

export async function renderPoster(canvas: HTMLCanvasElement, args: ExportArgs) {
	canvas.width = POSTER_W;
	canvas.height = POSTER_H;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;

	await ensureFonts();

	const { colors } = args;

	drawPosterBase(ctx, args);

	const box = LAYOUT.textBlock;
	// Text block background: its own image, or the background showing through.
	if (args.textBlockCanvas) {
		ctx.save();
		ctx.beginPath();
		ctx.rect(box.x, box.y, box.w, box.h);
		ctx.clip();
		drawImageCover(
			ctx,
			args.textBlockCanvas,
			args.textBlockCanvas.width,
			args.textBlockCanvas.height,
			box.x,
			box.y,
			box.w,
			box.h,
		);
		ctx.restore();
	} else {
		const backdrop = document.createElement("canvas");
		renderTextBlockBackdrop(backdrop, args);
		ctx.drawImage(backdrop, box.x, box.y);
	}

	// Relief (satin + bevel) of the area outside the frame, text block included
	// when it shows the background.
	applyRelief(ctx, !args.textBlockCanvas);

	// Grainy halo behind the header and time column texts
	const glow = document.createElement("canvas");
	renderGlow(glow, args);
	ctx.drawImage(glow, 0, 0);

	// 5. Header: title, optional badge, issue
	const title = args.title.toUpperCase();
	const t = LAYOUT.title;
	const toned = (
		text: string,
		x: number,
		baseline: number,
		st: TextStyle,
		align: CanvasTextAlign,
	) =>
		drawToned(ctx, st.opacity, colors.textColor, (m) =>
			drawStyledText(m, text, x, baseline, st, align, "#ffffff", 1),
		);
	toned(title, t.x, t.baseline, t.style, "left");
	if (args.badge.trim()) {
		drawBadge(ctx, args.badge.toUpperCase(), title, colors.textColor, colors.badgeColor);
	}
	const is = LAYOUT.issue;
	toned(args.issue.toUpperCase(), is.xRight, is.baseline, is.style, "right");

	// 6. Time column
	const tc = LAYOUT.timeCol;
	toned(args.day.toUpperCase(), tc.dayCenterX, tc.day.baseline, tc.day.style, "center");
	toned(args.timeStart, tc.timeX, tc.start.baseline, tc.start.style, "left");
	toned(args.timeEnd, tc.timeX, tc.end.baseline, tc.end.style, "left");
	drawArrow(ctx, colors.arrowColor);

	// 8. Text block content: top text from the top, bottom text up from the bottom
	ctx.save();
	setFont(ctx, box.style);
	const textX = box.x + box.padLeft;
	const textW = box.w - box.padLeft - box.padRight;
	const topLines = args.topText.trim()
		? wrapLines(ctx, args.topText.trim().toUpperCase(), textW)
		: [];
	const bottomLines = args.bottomText.trim()
		? wrapLines(ctx, args.bottomText.trim().toUpperCase(), textW)
		: [];
	ctx.restore();
	const firstTop = box.y + box.firstBaseline;
	const lastBottom = box.y + box.h - box.lastBaselineFromBottom;
	drawToned(ctx, box.style.opacity, colors.textColor, (m) => {
		topLines.forEach((line, i) => {
			drawStyledText(
				m,
				line,
				textX,
				firstTop + i * box.lineHeight,
				box.style,
				"left",
				"#ffffff",
				1,
			);
		});
		bottomLines.forEach((line, i) => {
			const baseline = lastBottom - (bottomLines.length - 1 - i) * box.lineHeight;
			drawStyledText(m, line, textX, baseline, box.style, "left", "#ffffff", 1);
		});
	});

	// 9. Logo, tinted with colors.logoColor
	try {
		const logoImg = await loadSvg(args.logoUrl);
		const nat = {
			w: logoImg.naturalWidth || 703,
			h: logoImg.naturalHeight || 167,
		};
		const ratio = nat.w / nat.h;
		let w = LAYOUT.logo.w;
		let h = w / ratio;
		if (h > LAYOUT.logo.h) {
			h = LAYOUT.logo.h;
			w = h * ratio;
		}
		const dx = LAYOUT.logo.xCenter - w / 2;
		const dy = LAYOUT.logo.yTop + (LAYOUT.logo.h - h) / 2;
		drawToned(ctx, LAYOUT.logo.opacity, colors.logoColor, (m) =>
			m.drawImage(logoImg, dx, dy, w, h),
		);
	} catch {
		// ignore
	}
}

export async function renderPosterToBlob(args: ExportArgs): Promise<Blob | null> {
	const canvas = document.createElement("canvas");
	await renderPoster(canvas, args);
	return new Promise<Blob | null>((resolve) => {
		canvas.toBlob((blob) => resolve(blob), "image/png");
	});
}

export function triggerDownload(blob: Blob, filename = "poster.png") {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.download = filename;
	a.href = url;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPoster(args: ExportArgs) {
	const blob = await renderPosterToBlob(args);
	if (!blob) return null;
	triggerDownload(blob);
	return blob;
}
