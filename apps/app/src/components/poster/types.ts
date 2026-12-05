import type { HalftoneMode } from "@vandale/halftone";

export type HalftoneParams = {
	cellW: number;
	cellH: number;
	gamma: number;
	rotation: number;
	mode: HalftoneMode;
	/** Tinted mode only: how much the gaps of the screen darken the image (0–1). */
	pattern?: number;
};

export type ImageSlot = {
	src: string | null;
	params: HalftoneParams;
	dark: string;
	light: string;
	/** Tinted mode only: mid color of the gradient (derived from light when null). */
	mid?: string | null;
	/** Optional second image mixed over the first one before the effect. */
	overlay?: ImageOverlay | null;
};

export type ImageOverlay = {
	src: string | null;
	/** Share of the overlay in the mixed luminance (0–1). */
	opacity: number;
	/** Gamma applied to the overlay before mixing. */
	gamma: number;
};

export const defaultOverlay: ImageOverlay = { src: null, opacity: 0.4, gamma: 1 };

export type PosterColors = {
	textColor: string;
	arrowColor: string;
	logoColor: string;
	/** Outline of the badge next to the title. */
	badgeColor: string;
};

export const POSTER_W = 1080;
export const POSTER_H = 1920;

export const defaultHalftone: HalftoneParams = {
	cellW: 12,
	cellH: 6,
	gamma: 0.8,
	rotation: 45,
	mode: "halftone",
};
