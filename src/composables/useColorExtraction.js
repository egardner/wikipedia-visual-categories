/**
 * Color extraction composable for extracting dominant colors from images.
 * Uses colorthief library for client-side color extraction.
 */

import { ref, computed } from 'vue';

/**
 * Extract and manage colors from images.
 * Provides dominant color, palette, and CSS helpers.
 *
 * @return {Object} Color extraction state and methods
 */
export function useColorExtraction() {
	const dominantColor = ref( null );
	const palette = ref( [] );
	const isExtracting = ref( false );
	const hasError = ref( false );

	// Default fallback color (Wikimedia blue)
	const fallbackColor = [ 51, 102, 204 ];

	/**
	 * Extract colors from an image URL.
	 * Uses dynamic import to avoid bundling colorthief if unused.
	 *
	 * @param {string} imageUrl - URL of the image to extract colors from
	 * @return {Promise<void>}
	 */
	const extractColors = async ( imageUrl ) => {
		if ( !imageUrl ) {
			return;
		}

		isExtracting.value = true;
		hasError.value = false;

		try {
			// Dynamic import colorthief
			const ColorThief = ( await import( 'colorthief' ) ).default;
			const colorThief = new ColorThief();

			// Create image element with CORS support
			const img = new Image();
			img.crossOrigin = 'Anonymous';

			await new Promise( ( resolve, reject ) => {
				img.onload = () => {
					// Ensure image is fully loaded and has dimensions
					if ( img.complete && img.naturalWidth > 0 ) {
						resolve();
					} else {
						reject( new Error( 'Image not fully loaded' ) );
					}
				};
				img.onerror = () => reject( new Error( 'Failed to load image' ) );
				img.src = imageUrl;
			} );

			// Extract dominant color and palette
			dominantColor.value = colorThief.getColor( img );
			palette.value = colorThief.getPalette( img, 5 ) || [];
		} catch ( error ) {
			console.warn( 'Color extraction failed:', error.message );
			hasError.value = true;
			// Use fallback color
			dominantColor.value = fallbackColor;
			palette.value = [];
		} finally {
			isExtracting.value = false;
		}
	};

	/**
	 * Reset color state.
	 */
	const resetColors = () => {
		dominantColor.value = null;
		palette.value = [];
		hasError.value = false;
	};

	/**
	 * Dominant color as CSS rgb string.
	 */
	const dominantColorCss = computed( () => {
		if ( !dominantColor.value ) {
			return null;
		}
		const [ r, g, b ] = dominantColor.value;
		return `rgb(${ r }, ${ g }, ${ b })`;
	} );

	/**
	 * Dominant color as CSS rgba string with transparency.
	 *
	 * @param {number} alpha - Opacity (0-1)
	 * @return {string|null} rgba CSS string
	 */
	const dominantColorRgba = ( alpha = 0.5 ) => {
		if ( !dominantColor.value ) {
			return null;
		}
		const [ r, g, b ] = dominantColor.value;
		return `rgba(${ r }, ${ g }, ${ b }, ${ alpha })`;
	};

	/**
	 * Calculate perceived brightness of the dominant color.
	 * Uses relative luminance formula.
	 *
	 * @return {number} Brightness value (0-255)
	 */
	const brightness = computed( () => {
		if ( !dominantColor.value ) {
			return 128;
		}
		const [ r, g, b ] = dominantColor.value;
		// Perceived brightness formula
		return ( r * 299 + g * 587 + b * 114 ) / 1000;
	} );

	/**
	 * Whether the dominant color is dark (needs light text).
	 */
	const isDarkColor = computed( () => brightness.value < 128 );

	/**
	 * Suggested text color for overlay on dominant color.
	 */
	const overlayTextColor = computed( () =>
		isDarkColor.value ? 'rgba(255, 255, 255, 0.95)' : 'rgba(0, 0, 0, 0.87)'
	);

	/**
	 * Gradient style for background.
	 * Creates a subtle gradient from dominant color.
	 */
	const gradientStyle = computed( () => {
		if ( !dominantColor.value ) {
			return {};
		}
		const [ r, g, b ] = dominantColor.value;
		return {
			background: `linear-gradient(
				135deg,
				rgba(${ r }, ${ g }, ${ b }, 0.15) 0%,
				rgba(${ r }, ${ g }, ${ b }, 0.05) 50%,
				transparent 100%
			)`
		};
	} );

	/**
	 * Vibrant gradient style for more dramatic effect.
	 */
	const vibrantGradientStyle = computed( () => {
		if ( !dominantColor.value ) {
			return {};
		}
		const [ r, g, b ] = dominantColor.value;
		return {
			background: `linear-gradient(
				180deg,
				rgba(${ r }, ${ g }, ${ b }, 0.4) 0%,
				rgba(${ r }, ${ g }, ${ b }, 0.2) 30%,
				rgba(${ r }, ${ g }, ${ b }, 0.05) 70%,
				transparent 100%
			)`
		};
	} );

	/**
	 * Get a color from the palette by index.
	 *
	 * @param {number} index - Palette index (0-4)
	 * @return {string|null} RGB CSS string
	 */
	const getPaletteColor = ( index ) => {
		const color = palette.value[ index ];
		if ( !color ) {
			return null;
		}
		const [ r, g, b ] = color;
		return `rgb(${ r }, ${ g }, ${ b })`;
	};

	return {
		dominantColor,
		palette,
		isExtracting,
		hasError,
		extractColors,
		resetColors,
		dominantColorCss,
		dominantColorRgba,
		brightness,
		isDarkColor,
		overlayTextColor,
		gradientStyle,
		vibrantGradientStyle,
		getPaletteColor
	};
}
