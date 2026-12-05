import { forwardRef, useCallback, useEffect, useRef } from "react";
import HalftoneWorker from "./halftone.worker?worker&inline";

// ─── IDB persistence ────────────────────────────────────────────────────────

const DB_NAME = "halftone";
const DB_VERSION = 1;
const STORE = "tiles";

let _db: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
	if (_db) return _db;
	_db = new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	return _db;
}

async function idbGet(key: string): Promise<Uint8ClampedArray | undefined> {
	try {
		const db = await openDb();
		return await new Promise((resolve, reject) => {
			const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
			req.onsuccess = () => resolve(req.result as Uint8ClampedArray | undefined);
			req.onerror = () => reject(req.error);
		});
	} catch {
		return undefined;
	}
}

function idbSet(key: string, data: Uint8ClampedArray): void {
	openDb()
		.then(
			(db) =>
				new Promise<void>((resolve, reject) => {
					const req = db.transaction(STORE, "readwrite").objectStore(STORE).put(data, key);
					req.onsuccess = () => resolve();
					req.onerror = () => reject(req.error);
				}),
		)
		.catch(() => {});
}

// ─── In-memory L1 cache (session-scoped) ────────────────────────────────────

const memCache = new Map<string, Uint8ClampedArray>();

const CACHE_VERSION = 14;

// ─── Helpers ────────────────────────────────────────────────────────────────

function resolveColor(color: string): string {
	if (color.startsWith("var(")) {
		const name = color.slice(4, -1).trim();
		return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	}
	if (color.startsWith("--")) {
		return getComputedStyle(document.documentElement).getPropertyValue(color).trim();
	}
	return color;
}

function hexToRgb(hex: string): [number, number, number] {
	const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
	if (!result) return [0, 0, 0];
	return [
		Number.parseInt(result[1], 16),
		Number.parseInt(result[2], 16),
		Number.parseInt(result[3], 16),
	];
}

function cacheKey(
	src: string,
	w: number,
	h: number,
	dark: string,
	light: string,
	cellW: number,
	cellH: number,
	gamma: number,
	rotation: number,
	mode: HalftoneMode,
	mid: string,
	overlay: string,
	pattern: number,
): string {
	// Bump CACHE_VERSION whenever the worker output changes for the same inputs.
	return `${CACHE_VERSION}|${src}|${w}x${h}|${dark}|${light}|${cellW}|${cellH}|${gamma}|${rotation}|${mode}|${mid}|${overlay}|${pattern}`;
}

function loadImage(url: string, crossOrigin?: "anonymous" | "use-credentials") {
	return new Promise<HTMLImageElement>((resolve, reject) => {
		const img = new Image();
		if (crossOrigin) img.crossOrigin = crossOrigin;
		img.onload = () => resolve(img);
		img.onerror = reject;
		img.src = url;
	});
}

/** Draws an image covering a w × h canvas (like object-fit: cover). */
function drawCover(
	ctx: OffscreenCanvasRenderingContext2D,
	img: HTMLImageElement,
	w: number,
	h: number,
) {
	const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
	const dw = img.naturalWidth * scale;
	const dh = img.naturalHeight * scale;
	ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * "halftone": two-color halftone (each pixel is dark or light).
 * "tinted": the photo with a screen pattern in "lighter color" blend
 * (tile of cellW × cellH px), mapped onto the dark→light gradient.
 */
export type HalftoneMode = "halftone" | "tinted";

export interface HalftoneImageProps {
	src: string;
	darkColor?: string;
	lightColor?: string;
	className?: string;
	style?: React.CSSProperties;
	crossOrigin?: "anonymous" | "use-credentials";
	cellW?: number;
	cellH?: number;
	gamma?: number;
	onReady?: () => void;
	/** Fix the render width in px, overriding the viewport-based calculation. */
	outputWidth?: number;
	/**
	 * Render height in px the image must cover (with outputWidth, like
	 * object-fit: cover), so it is not upscaled once displayed.
	 */
	outputHeight?: number;
	/** Rotation of the halftone grid in degrees. Default 45. */
	rotation?: number;
	/** Rendering mode. Default "halftone". */
	mode?: HalftoneMode;
	/** Tinted mode: mid color of the gradient. Derived from lightColor when omitted. */
	midColor?: string | null;
	/**
	 * Optional second image laid over `src` (cover-fitted on it) before the
	 * effect: luminances are mixed, `overlayOpacity` of the overlay with its own
	 * `overlayGamma`.
	 */
	overlaySrc?: string | null;
	overlayOpacity?: number;
	overlayGamma?: number;
	/**
	 * Tinted mode: how much the black gaps of the screen pattern darken the
	 * image, like a pattern overlay in hard light (0 = light touch, 1 = gaps go
	 * to black). Default 0.
	 */
	patternStrength?: number;
}

export const HalftoneImage = forwardRef<HTMLCanvasElement, HalftoneImageProps>(
	function HalftoneImage(
		{
			src,
			darkColor = "#082463",
			lightColor = "#39a2ff",
			className,
			style,
			crossOrigin,
			cellW = 16,
			cellH = 8,
			gamma = 0.8,
			onReady,
			outputWidth,
			outputHeight,
			rotation = 45,
			mode = "halftone",
			midColor,
			overlaySrc,
			overlayOpacity = 0.4,
			overlayGamma = 1,
			patternStrength = 0,
		},
		forwardedRef,
	) {
		const localRef = useRef<HTMLCanvasElement>(null);
		const onReadyRef = useRef(onReady);
		useEffect(() => {
			onReadyRef.current = onReady;
		});

		const setRef = useCallback(
			(node: HTMLCanvasElement | null) => {
				(localRef as React.RefObject<HTMLCanvasElement | null>).current = node;
				if (typeof forwardedRef === "function") forwardedRef(node);
				else if (forwardedRef)
					(forwardedRef as React.RefObject<HTMLCanvasElement | null>).current = node;
			},
			[forwardedRef],
		);

		useEffect(() => {
			const canvas = localRef.current;
			if (!canvas) return;

			const ctx = canvas.getContext("2d", { willReadFrequently: true });
			if (!ctx) return;

			const resolvedDark = resolveColor(darkColor);
			const resolvedLight = resolveColor(lightColor);
			const [dr, dg, db] = hexToRgb(resolvedDark);
			const [lr, lg, lb] = hexToRgb(resolvedLight);

			let worker: Worker | null = null;
			let aborted = false;

			const paint = (w: number, h: number, data: Uint8ClampedArray) => {
				if (aborted) return;
				canvas.width = w;
				canvas.height = h;
				ctx.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
				onReadyRef.current?.();
			};

			const img = new Image();
			if (crossOrigin) img.crossOrigin = crossOrigin;

			img.onload = async () => {
				if (aborted) return;

				const dpr = window.devicePixelRatio ?? 1;
				const renderW = outputWidth ?? (canvas.clientWidth > 0 ? canvas.clientWidth * dpr : 1920);
				const scale = Math.min(
					1,
					Math.max(renderW / img.naturalWidth, (outputHeight ?? 0) / img.naturalHeight),
				);
				const w = Math.max(1, Math.round(img.naturalWidth * scale));
				const h = Math.max(1, Math.round(img.naturalHeight * scale));

				canvas.width = w;
				canvas.height = h;
				ctx.fillStyle = `rgb(${dr} ${dg} ${db})`;
				ctx.fillRect(0, 0, w, h);

				const key = cacheKey(
					src,
					w,
					h,
					resolvedDark,
					resolvedLight,
					cellW,
					cellH,
					gamma,
					rotation,
					mode,
					midColor ?? "",
					overlaySrc ? `${overlaySrc}@${overlayOpacity}^${overlayGamma}` : "",
					patternStrength,
				);

				const mem = memCache.get(key);
				if (mem) {
					paint(w, h, mem);
					return;
				}

				const persisted = await idbGet(key);
				if (aborted) return;
				if (persisted) {
					memCache.set(key, persisted);
					paint(w, h, persisted);
					return;
				}

				const offscreen = new OffscreenCanvas(w, h);
				const offCtx = offscreen.getContext("2d");
				if (!offCtx || aborted) return;
				offCtx.drawImage(img, 0, 0, w, h);
				const pixels = offCtx.getImageData(0, 0, w, h).data;

				let overlayPixels: Uint8ClampedArray | null = null;
				if (overlaySrc) {
					const overlay = await loadImage(overlaySrc, crossOrigin).catch(() => null);
					if (aborted) return;
					if (overlay) {
						const ov = new OffscreenCanvas(w, h);
						const ovCtx = ov.getContext("2d");
						if (ovCtx) {
							drawCover(ovCtx, overlay, w, h);
							overlayPixels = ovCtx.getImageData(0, 0, w, h).data;
						}
					}
				}

				worker = new HalftoneWorker();

				worker.onmessage = ({ data: out }: MessageEvent<Uint8ClampedArray>) => {
					memCache.set(key, out);
					idbSet(key, out);
					paint(w, h, out);
					worker?.terminate();
					worker = null;
				};

				worker.postMessage(
					{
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
						mid: midColor ? hexToRgb(resolveColor(midColor)) : null,
						overlay: overlayPixels,
						overlayOpacity,
						overlayGamma,
						patternStrength,
					},
					overlayPixels ? [pixels.buffer, overlayPixels.buffer] : [pixels.buffer],
				);
			};

			img.src = src;

			return () => {
				aborted = true;
				worker?.terminate();
			};
		}, [
			src,
			darkColor,
			lightColor,
			crossOrigin,
			cellW,
			cellH,
			gamma,
			outputWidth,
			outputHeight,
			rotation,
			mode,
			midColor,
			overlaySrc,
			overlayOpacity,
			overlayGamma,
			patternStrength,
		]);

		return <canvas ref={setRef} className={className} style={style} />;
	},
);
