import logoUrl from "@/assets/logo_vndl.svg?url";
import { uploadImage } from "@/lib/upload";
import { HalftoneImage, deriveMidColor } from "@vandale/halftone";
import { Download, Loader2 } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { ZoomableView } from "./ZoomableView";
import { renderPoster, renderPosterToBlob, triggerDownload } from "./poster/exportPoster";
import { LAYOUT, POSTER_H, POSTER_W } from "./poster/layout";
import {
	type HalftoneParams,
	type ImageOverlay,
	type ImageSlot,
	type PosterColors,
	defaultHalftone,
	defaultOverlay,
} from "./poster/types";
import { ColorPicker } from "./ui/ColorPicker";
import { ImageDrop } from "./ui/ImageDrop";
import { Slider } from "./ui/Slider";

export type PosterState = {
	background: ImageSlot;
	frameImg: ImageSlot;
	textBlockImg: ImageSlot;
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

function makeSlot(dark: string, light: string, override: Partial<HalftoneParams> = {}): ImageSlot {
	return { src: null, params: { ...defaultHalftone, ...override }, dark, light };
}

export function defaultPosterState(): PosterState {
	return {
		background: makeSlot("#0a1f2e", "#8be3c3"),
		frameImg: makeSlot("#0a1f2e", "#8be3c3"),
		textBlockImg: makeSlot("#0a1e1a", "#0a1e1a"),
		title: "AQUAPLANING",
		badge: "",
		issue: "N°14",
		day: "LUNDI",
		timeStart: "20:00",
		timeEnd: "22:30",
		topText: "Environ 2h30 de pure nostalgie avec Maya ce soir.",
		bottomText: "Musiques de jeux vidéos et souvenirs.",
		colors: {
			textColor: "#8be3c3",
			arrowColor: "#8be3c3",
			logoColor: "#000000",
			badgeColor: "#bd66ba",
		},
	};
}

export type PosterEditorProps = {
	initialState?: PosterState;
	onStateChange?: (state: PosterState) => void;
	onAfterDownload?: (blob: Blob) => void | Promise<void>;
	headerSlot?: ReactNode;
};

export function PosterEditor({
	initialState,
	onStateChange,
	onAfterDownload,
	headerSlot,
}: PosterEditorProps = {}) {
	const initial = useMemo(() => initialState ?? defaultPosterState(), [initialState]);

	const [background, setBackground] = useState<ImageSlot>(initial.background);
	const [frameImg, setFrameImg] = useState<ImageSlot>(initial.frameImg);
	const [textBlockImg, setTextBlockImg] = useState<ImageSlot>(initial.textBlockImg);
	const [title, setTitle] = useState(initial.title);
	const [badge, setBadge] = useState(initial.badge ?? "");
	const [issue, setIssue] = useState(initial.issue);
	const [day, setDay] = useState(initial.day);
	const [timeStart, setTimeStart] = useState(initial.timeStart);
	const [timeEnd, setTimeEnd] = useState(initial.timeEnd);
	const [topText, setTopText] = useState(initial.topText);
	const [bottomText, setBottomText] = useState(initial.bottomText);
	const [colors, setColors] = useState<PosterColors>(initial.colors);

	const [bgReady, setBgReady] = useState(false);
	const [frameReady, setFrameReady] = useState(false);
	const [textReady, setTextReady] = useState(false);
	const [uploading, setUploading] = useState<Record<string, boolean>>({});
	const bgCanvasRef = useRef<HTMLCanvasElement>(null);
	const frameCanvasRef = useRef<HTMLCanvasElement>(null);
	const textCanvasRef = useRef<HTMLCanvasElement>(null);
	const previewWrapRef = useRef<HTMLDivElement>(null);
	const [scale, setScale] = useState(1);

	useLayoutEffect(() => {
		const wrap = previewWrapRef.current;
		if (!wrap) return;
		const measure = () => {
			const { clientWidth, clientHeight } = wrap;
			const s = Math.min(clientWidth / POSTER_W, clientHeight / POSTER_H);
			setScale(s > 0 ? s : 1);
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(wrap);
		return () => ro.disconnect();
	}, []);

	// Emit state snapshot whenever anything changes (skip the first render).
	const firstEmit = useRef(true);
	useEffect(() => {
		if (firstEmit.current) {
			firstEmit.current = false;
			return;
		}
		onStateChange?.({
			background,
			frameImg,
			textBlockImg,
			title,
			badge,
			issue,
			day,
			timeStart,
			timeEnd,
			topText,
			bottomText,
			colors,
		});
	}, [
		background,
		frameImg,
		textBlockImg,
		title,
		badge,
		issue,
		day,
		timeStart,
		timeEnd,
		topText,
		bottomText,
		colors,
		onStateChange,
	]);

	const uploadForSlot = useCallback(
		async (
			slotKey: string,
			setter: React.Dispatch<React.SetStateAction<ImageSlot>>,
			readySetter: (v: boolean) => void,
			file: File,
			prevUrl: string | null,
			field: "src" | "overlay" = "src",
		) => {
			setUploading((m) => ({ ...m, [`${slotKey}:${field}`]: true }));
			readySetter(false);
			try {
				const url = await uploadImage(file, prevUrl);
				setter((s) =>
					field === "src"
						? { ...s, src: url }
						: { ...s, overlay: { ...(s.overlay ?? defaultOverlay), src: url } },
				);
			} catch (e) {
				console.error(e);
			} finally {
				setUploading((m) => ({ ...m, [`${slotKey}:${field}`]: false }));
			}
		},
		[],
	);

	const makeParamUpdater =
		(setter: React.Dispatch<React.SetStateAction<ImageSlot>>, readySetter: (v: boolean) => void) =>
		<K extends keyof HalftoneParams>(k: K, v: HalftoneParams[K]) => {
			setter((p) => ({ ...p, params: { ...p.params, [k]: v } }));
			readySetter(false);
		};

	const makeOverlayUpdater =
		(setter: React.Dispatch<React.SetStateAction<ImageSlot>>, readySetter: (v: boolean) => void) =>
		(patch: Partial<ImageOverlay> | null) => {
			setter((p) => ({
				...p,
				overlay: patch ? { ...(p.overlay ?? defaultOverlay), ...patch } : null,
			}));
			readySetter(false);
		};

	const makeColorUpdater =
		(setter: React.Dispatch<React.SetStateAction<ImageSlot>>, readySetter: (v: boolean) => void) =>
		(key: "dark" | "light" | "mid", v: string | null) => {
			setter((p) => ({ ...p, [key]: v }));
			readySetter(false);
		};

	const [exportStatus, setExportStatus] = useState<
		"idle" | "rendering" | "publishing" | "saving-export"
	>("idle");
	const anyUploading = Object.values(uploading).some(Boolean);
	const canDownload =
		!anyUploading &&
		exportStatus === "idle" &&
		(!background.src || bgReady) &&
		(!frameImg.src || frameReady) &&
		(!textBlockImg.src || textReady);

	// Warn if the user tries to close the tab while exporting.
	useEffect(() => {
		if (exportStatus === "idle") return;
		const onBeforeUnload = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => window.removeEventListener("beforeunload", onBeforeUnload);
	}, [exportStatus]);

	const handleDownload = async () => {
		try {
			setExportStatus("rendering");
			const blob = await renderPosterToBlob({
				backgroundCanvas: background.src ? bgCanvasRef.current : null,
				frameCanvas: frameImg.src ? frameCanvasRef.current : null,
				textBlockCanvas: textBlockImg.src ? textCanvasRef.current : null,
				backgroundFill: background.dark,
				textBlockFill: textBlockImg.dark,
				logoUrl,
				title,
				badge,
				issue,
				day,
				timeStart,
				timeEnd,
				topText,
				bottomText,
				colors,
			});
			if (!blob) {
				setExportStatus("idle");
				return;
			}
			// Upload+persist FIRST so the user can't quit mid-flight and skip saving
			// the gallery copy. Only once that's guaranteed do we trigger the download.
			if (onAfterDownload) {
				setExportStatus("publishing");
				try {
					await onAfterDownload(blob);
				} catch (e) {
					console.error(e);
					alert("Failed to publish the export. Your download will still proceed.");
				}
			}
			triggerDownload(blob);
		} finally {
			setExportStatus("idle");
		}
	};

	return (
		<div className="flex h-full flex-col md:flex-row overflow-hidden">
			<aside className="order-last md:order-first flex flex-1 md:flex-none md:w-80 md:shrink-0 flex-col gap-5 border-t border-ink-700 md:border-t-0 md:border-r p-4 md:p-5 overflow-y-auto overflow-x-hidden">
				{headerSlot ?? (
					<header>
						<span className="text-xs text-ink-300 tracking-widest uppercase">Story Composer</span>
					</header>
				)}

				<ImageSection
					label="Background"
					slot={background}
					uploading={!!uploading["bg:src"]}
					uploadingOverlay={!!uploading["bg:overlay"]}
					onFile={(file) => uploadForSlot("bg", setBackground, setBgReady, file, background.src)}
					onParam={makeParamUpdater(setBackground, setBgReady)}
					onColor={makeColorUpdater(setBackground, setBgReady)}
					onOverlayFile={(file) =>
						uploadForSlot(
							"bg",
							setBackground,
							setBgReady,
							file,
							background.overlay?.src ?? null,
							"overlay",
						)
					}
					onOverlay={makeOverlayUpdater(setBackground, setBgReady)}
				/>
				<ImageSection
					label="Frame"
					slot={frameImg}
					uploading={!!uploading["frame:src"]}
					uploadingOverlay={!!uploading["frame:overlay"]}
					onFile={(file) => uploadForSlot("frame", setFrameImg, setFrameReady, file, frameImg.src)}
					onParam={makeParamUpdater(setFrameImg, setFrameReady)}
					onColor={makeColorUpdater(setFrameImg, setFrameReady)}
					onOverlayFile={(file) =>
						uploadForSlot(
							"frame",
							setFrameImg,
							setFrameReady,
							file,
							frameImg.overlay?.src ?? null,
							"overlay",
						)
					}
					onOverlay={makeOverlayUpdater(setFrameImg, setFrameReady)}
				/>
				<ImageSection
					label="Text block"
					slot={textBlockImg}
					uploading={!!uploading["text:src"]}
					uploadingOverlay={!!uploading["text:overlay"]}
					onFile={(file) =>
						uploadForSlot("text", setTextBlockImg, setTextReady, file, textBlockImg.src)
					}
					onParam={makeParamUpdater(setTextBlockImg, setTextReady)}
					onColor={makeColorUpdater(setTextBlockImg, setTextReady)}
					onOverlayFile={(file) =>
						uploadForSlot(
							"text",
							setTextBlockImg,
							setTextReady,
							file,
							textBlockImg.overlay?.src ?? null,
							"overlay",
						)
					}
					onOverlay={makeOverlayUpdater(setTextBlockImg, setTextReady)}
				/>

				<section className="flex flex-col gap-3">
					<span className="text-xs text-ink-300 uppercase tracking-widest">Header</span>
					<div className="flex gap-2">
						<TextField label="Title" value={title} onChange={setTitle} />
						<TextField label="Badge" value={badge} onChange={setBadge} />
					</div>
					<TextField label="Issue" value={issue} onChange={setIssue} />
				</section>

				<section className="flex flex-col gap-3">
					<span className="text-xs text-ink-300 uppercase tracking-widest">Time column</span>
					<TextField label="Day" value={day} onChange={setDay} />
					<div className="flex gap-2">
						<TextField label="Start" value={timeStart} onChange={setTimeStart} />
						<TextField label="End" value={timeEnd} onChange={setTimeEnd} />
					</div>
				</section>

				<section className="flex flex-col gap-3">
					<span className="text-xs text-ink-300 uppercase tracking-widest">Text blocks</span>
					<TextArea label="Top" value={topText} onChange={setTopText} />
					<TextArea label="Bottom" value={bottomText} onChange={setBottomText} />
				</section>

				<section className="flex flex-col gap-3">
					<span className="text-xs text-ink-300 uppercase tracking-widest">Poster colors</span>
					<div className="flex gap-3">
						<ColorPicker
							label="Text"
							value={colors.textColor}
							onChange={(v) => setColors((c) => ({ ...c, textColor: v }))}
						/>
						<ColorPicker
							label="Arrow"
							value={colors.arrowColor}
							onChange={(v) => setColors((c) => ({ ...c, arrowColor: v }))}
						/>
						<ColorPicker
							label="Logo"
							value={colors.logoColor}
							onChange={(v) => setColors((c) => ({ ...c, logoColor: v }))}
						/>
						<ColorPicker
							label="Badge"
							value={colors.badgeColor}
							onChange={(v) => setColors((c) => ({ ...c, badgeColor: v }))}
						/>
					</div>
				</section>

				<div className="sticky bottom-0 -mx-4 px-4 pb-4 pt-2 bg-ink-950 md:static md:mx-0 md:px-0 md:pb-0 md:pt-0 mt-auto">
					<button
						type="button"
						disabled={!canDownload}
						onClick={handleDownload}
						className="flex w-full items-center justify-center gap-2 rounded bg-accent px-4 py-2.5 text-sm font-medium text-ink-950 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-30"
					>
						{exportStatus === "rendering" ? (
							<>
								<Loader2 size={16} className="animate-spin" /> Rendering…
							</>
						) : exportStatus === "publishing" ? (
							<>
								<Loader2 size={16} className="animate-spin" /> Publishing…
							</>
						) : (
							<>
								<Download size={16} /> Download PNG
							</>
						)}
					</button>
					{exportStatus === "publishing" ? (
						<p className="mt-1 text-center text-[10px] text-ink-400">
							Uploading to gallery — please keep this tab open.
						</p>
					) : null}
				</div>
			</aside>

			<main
				ref={previewWrapRef}
				className="order-first md:order-last h-[50vh] md:h-auto md:flex-1 overflow-hidden p-4"
			>
				<ZoomableView className="h-full w-full">
					<div
						style={{
							width: POSTER_W,
							height: POSTER_H,
							transform: `scale(${scale})`,
							transformOrigin: "center",
							flexShrink: 0,
						}}
					>
						<Poster
							background={background}
							frameImg={frameImg}
							textBlockImg={textBlockImg}
							title={title}
							badge={badge}
							issue={issue}
							day={day}
							timeStart={timeStart}
							timeEnd={timeEnd}
							topText={topText}
							bottomText={bottomText}
							colors={colors}
							bgCanvasRef={bgCanvasRef}
							frameCanvasRef={frameCanvasRef}
							textCanvasRef={textCanvasRef}
							onBgReady={() => setBgReady(true)}
							onFrameReady={() => setFrameReady(true)}
							onTextReady={() => setTextReady(true)}
						/>
					</div>
				</ZoomableView>
			</main>
		</div>
	);
}

function ImageSection({
	label,
	slot,
	uploading,
	onFile,
	onParam,
	onColor,
	uploadingOverlay,
	onOverlayFile,
	onOverlay,
}: {
	label: string;
	slot: ImageSlot;
	uploading: boolean;
	onFile: (file: File) => void;
	onParam: <K extends keyof HalftoneParams>(k: K, v: HalftoneParams[K]) => void;
	onColor: (key: "dark" | "light" | "mid", v: string | null) => void;
	uploadingOverlay: boolean;
	onOverlayFile: (file: File) => void;
	onOverlay: (patch: Partial<ImageOverlay> | null) => void;
}) {
	return (
		<section className="flex flex-col gap-3">
			<ImageDrop label={label} hasImage={!!slot.src} onFile={onFile} compact />
			{uploading ? (
				<div className="flex items-center gap-2 text-xs text-ink-300">
					<Loader2 size={12} className="animate-spin" /> Uploading…
				</div>
			) : null}
			<div className="flex gap-3">
				<ColorPicker label="Dark" value={slot.dark} onChange={(v) => onColor("dark", v)} />
				<ColorPicker label="Light" value={slot.light} onChange={(v) => onColor("light", v)} />
				{slot.params.mode === "tinted" ? (
					<ColorPicker
						label={slot.mid ? "Mid" : "Mid (auto)"}
						value={slot.mid ?? deriveMidColor(slot.light)}
						onChange={(v) => onColor("mid", v)}
					/>
				) : null}
			</div>
			{slot.params.mode === "tinted" && slot.mid ? (
				<button
					type="button"
					onClick={() => onColor("mid", null)}
					className="self-start text-[10px] uppercase tracking-widest text-ink-400 hover:text-ink-200"
				>
					Mid auto
				</button>
			) : null}
			<details className="text-xs">
				<summary className="cursor-pointer text-ink-300 uppercase tracking-widest">
					Halftone
				</summary>
				<div className="mt-2 flex flex-col gap-3">
					<fieldset className="m-0 flex gap-1 border-0 p-0" aria-label="Mode">
						{(
							[
								["halftone", "Halftone"],
								["tinted", "Photo + trame"],
							] as const
						).map(([value, text]) => (
							<button
								key={value}
								type="button"
								onClick={() => onParam("mode", value)}
								className={`flex-1 rounded border px-2 py-1 text-[10px] uppercase tracking-widest ${
									slot.params.mode === value
										? "border-accent text-accent"
										: "border-ink-600 text-ink-300 hover:border-ink-400"
								}`}
							>
								{text}
							</button>
						))}
					</fieldset>
					<Slider
						label="Cell W"
						value={slot.params.cellW}
						min={2}
						max={64}
						step={1}
						format={String}
						onChange={(v) => onParam("cellW", v)}
					/>
					<Slider
						label="Cell H"
						value={slot.params.cellH}
						min={1}
						max={64}
						step={1}
						format={String}
						onChange={(v) => onParam("cellH", v)}
					/>
					<Slider
						label="Gamma"
						value={slot.params.gamma}
						min={0.1}
						max={3}
						step={0.05}
						format={(v) => v.toFixed(2)}
						onChange={(v) => onParam("gamma", v)}
					/>
					<Slider
						label="Rotation"
						value={slot.params.rotation}
						min={0}
						max={360}
						step={1}
						format={(v) => `${v}°`}
						onChange={(v) => onParam("rotation", v)}
					/>
					{slot.params.mode === "tinted" ? (
						<Slider
							label="Pattern"
							value={slot.params.pattern ?? 0}
							min={0}
							max={1}
							step={0.05}
							format={(v) => v.toFixed(2)}
							onChange={(v) => onParam("pattern", v)}
						/>
					) : null}
				</div>
			</details>
			<details className="text-xs">
				<summary className="cursor-pointer text-ink-300 uppercase tracking-widest">Overlay</summary>
				<div className="mt-2 flex flex-col gap-3">
					<ImageDrop
						label="Overlay image"
						hasImage={!!slot.overlay?.src}
						onFile={onOverlayFile}
						compact
					/>
					{uploadingOverlay ? (
						<div className="flex items-center gap-2 text-xs text-ink-300">
							<Loader2 size={12} className="animate-spin" /> Uploading…
						</div>
					) : null}
					{slot.overlay?.src ? (
						<>
							<Slider
								label="Opacity"
								value={slot.overlay.opacity}
								min={0}
								max={1}
								step={0.01}
								format={(v) => `${Math.round(v * 100)}%`}
								onChange={(v) => onOverlay({ opacity: v })}
							/>
							<Slider
								label="Gamma"
								value={slot.overlay.gamma}
								min={0.1}
								max={3}
								step={0.05}
								format={(v) => v.toFixed(2)}
								onChange={(v) => onOverlay({ gamma: v })}
							/>
							<button
								type="button"
								onClick={() => onOverlay(null)}
								className="self-start text-[10px] uppercase tracking-widest text-ink-400 hover:text-ink-200"
							>
								Remove overlay
							</button>
						</>
					) : null}
				</div>
			</details>
		</section>
	);
}

function TextField({
	label,
	value,
	onChange,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
}) {
	return (
		<label className="flex min-w-0 flex-1 flex-col gap-1">
			<span className="text-[10px] text-ink-400 uppercase tracking-widest">{label}</span>
			<input
				type="text"
				value={value}
				onChange={(e) => onChange(e.target.value)}
				className="w-full min-w-0 rounded border border-ink-600 bg-ink-900 px-2 py-1.5 text-sm text-ink-100 focus:border-accent focus:outline-none"
			/>
		</label>
	);
}

function TextArea({
	label,
	value,
	onChange,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
}) {
	return (
		<label className="flex flex-col gap-1">
			<span className="text-[10px] text-ink-400 uppercase tracking-widest">{label}</span>
			<textarea
				value={value}
				onChange={(e) => onChange(e.target.value)}
				rows={3}
				className="rounded border border-ink-600 bg-ink-900 p-2 text-xs text-ink-100 focus:border-accent focus:outline-none"
			/>
		</label>
	);
}

/**
 * Poster preview. The halftone images are computed in hidden canvases, and the
 * visible canvas is painted by `renderPoster`, the same function as the PNG
 * export, so the preview and the download always match.
 */
export function Poster({
	background,
	frameImg,
	textBlockImg,
	title,
	badge,
	issue,
	day,
	timeStart,
	timeEnd,
	topText,
	bottomText,
	colors,
	bgCanvasRef,
	frameCanvasRef,
	textCanvasRef,
	onBgReady,
	onFrameReady,
	onTextReady,
}: {
	background: ImageSlot;
	frameImg: ImageSlot;
	textBlockImg: ImageSlot;
	title: string;
	badge: string;
	issue: string;
	day: string;
	timeStart: string;
	timeEnd: string;
	topText: string;
	bottomText: string;
	colors: PosterColors;
	bgCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
	frameCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
	textCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
	onBgReady?: () => void;
	onFrameReady?: () => void;
	onTextReady?: () => void;
}) {
	const localBg = useRef<HTMLCanvasElement>(null);
	const localFrame = useRef<HTMLCanvasElement>(null);
	const localText = useRef<HTMLCanvasElement>(null);
	const bgRef = bgCanvasRef ?? localBg;
	const frRef = frameCanvasRef ?? localFrame;
	const txRef = textCanvasRef ?? localText;
	const outRef = useRef<HTMLCanvasElement>(null);
	// Bumped when a halftone canvas repaints, so the preview repaints too.
	const [imagesVersion, setImagesVersion] = useState(0);
	const bump = useCallback(() => setImagesVersion((v) => v + 1), []);
	const box = LAYOUT.textBlock;

	// biome-ignore lint/correctness/useExhaustiveDependencies: imagesVersion signals a canvas repaint
	useEffect(() => {
		const canvas = outRef.current;
		if (!canvas) return;
		let cancelled = false;
		const frameId = requestAnimationFrame(() => {
			const offscreen = document.createElement("canvas");
			renderPoster(offscreen, {
				backgroundCanvas: background.src ? bgRef.current : null,
				frameCanvas: frameImg.src ? frRef.current : null,
				textBlockCanvas: textBlockImg.src ? txRef.current : null,
				backgroundFill: background.dark,
				textBlockFill: textBlockImg.dark,
				logoUrl,
				title,
				badge,
				issue,
				day,
				timeStart,
				timeEnd,
				topText,
				bottomText,
				colors,
			}).then(() => {
				if (cancelled) return;
				canvas.width = POSTER_W;
				canvas.height = POSTER_H;
				canvas.getContext("2d")?.drawImage(offscreen, 0, 0);
			});
		});
		return () => {
			cancelled = true;
			cancelAnimationFrame(frameId);
		};
	}, [
		background.src,
		background.dark,
		frameImg.src,
		textBlockImg.src,
		textBlockImg.dark,
		title,
		badge,
		issue,
		day,
		timeStart,
		timeEnd,
		topText,
		bottomText,
		colors,
		imagesVersion,
	]);

	const halftone = (
		slot: ImageSlot,
		ref: React.RefObject<HTMLCanvasElement | null>,
		width: number,
		height: number,
		onReady?: () => void,
	) =>
		slot.src ? (
			<HalftoneImage
				ref={ref}
				src={slot.src}
				crossOrigin="anonymous"
				darkColor={slot.dark}
				lightColor={slot.light}
				midColor={slot.mid}
				overlaySrc={slot.overlay?.src ?? null}
				overlayOpacity={slot.overlay?.opacity}
				overlayGamma={slot.overlay?.gamma}
				cellW={slot.params.cellW}
				cellH={slot.params.cellH}
				gamma={slot.params.gamma}
				rotation={slot.params.rotation}
				mode={slot.params.mode}
				patternStrength={slot.params.pattern ?? 0}
				outputWidth={width}
				outputHeight={height}
				onReady={() => {
					onReady?.();
					bump();
				}}
			/>
		) : null;

	return (
		<div style={{ position: "relative", width: POSTER_W, height: POSTER_H }}>
			<div style={{ display: "none" }}>
				{halftone(background, bgRef, POSTER_W, POSTER_H, onBgReady)}
				{halftone(frameImg, frRef, POSTER_W, POSTER_H, onFrameReady)}
				{halftone(textBlockImg, txRef, box.w, box.h, onTextReady)}
			</div>
			<canvas
				ref={outRef}
				width={POSTER_W}
				height={POSTER_H}
				style={{
					display: "block",
					width: POSTER_W,
					height: POSTER_H,
					backgroundColor: background.dark,
				}}
			/>
		</div>
	);
}
