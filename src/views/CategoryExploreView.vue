<template>
	<div class="explore">
		<!-- Loading State -->
		<div v-if="status === 'loading'" class="explore__loading">
			<div class="explore__loading-content">
				<CdxProgressBar />
				<p>Discovering content...</p>
			</div>
		</div>

		<!-- Error State -->
		<div v-else-if="status === 'error'" class="explore__error">
			<CdxMessage type="error">
				{{ error }}
			</CdxMessage>
		</div>

		<!-- Main Content -->
		<div
			v-else-if="status === 'ready'"
			:class="['explore__viewport', { 'explore__viewport--transitioning': isTransitioning }]"
			ref="viewport"
			@touchstart="onSwipeStart"
			@touchmove="onSwipeMove"
			@touchend="onSwipeEnd"
			@mousedown="onSwipeStart"
			@mousemove="onSwipeMove"
			@mouseup="onSwipeEnd"
			@mouseleave="onSwipeEnd"
		>
			<!-- Dot grid background -->
			<div class="explore__grid" />

			<!-- Category Title -->
			<div class="explore__title-block" :style="positions.title">
				<h1 class="explore__title">{{ categoryTitle }}</h1>
			</div>

			<!-- Hero Image (current featured article) -->
			<div
				v-if="activeArticle?.thumbnail"
				class="explore__hero-block"
				:style="heroPosition"
				:key="'hero-' + activeArticle.pageid"
			>
				<img
					:src="activeArticle.thumbnail.url"
					:alt="activeArticle.title"
					class="explore__hero-image"
				/>
			</div>

			<!-- Article Info Block -->
			<div
				class="explore__article-block"
				:style="articlePosition"
				:key="'article-' + activeArticle?.pageid"
			>
				<h2 class="explore__article-title">
					<RouterLink :to="`/wiki/${encodeURIComponent(activeArticle?.title?.replace(/ /g, '_') || '')}`">
						{{ activeArticle?.title }}
					</RouterLink>
				</h2>
				<p class="explore__article-text">{{ firstParagraph }}</p>
			</div>

			<!-- Scattered Article Images -->
			<div
				v-for="(image, index) in articleImages"
				:key="'img-' + image.title"
				class="explore__image-block"
				:style="getImagePosition(index)"
			>
				<img :src="image.url" :alt="image.title" loading="lazy" />
			</div>

			<!-- Scattered Commons Media -->
			<div
				v-for="(media, index) in commonsMedia.slice(0, 8)"
				:key="'commons-' + media.pageid"
				class="explore__commons-block"
				:style="getCommonsPosition(index)"
			>
				<a :href="media.originalUrl" target="_blank" rel="noopener">
					<img :src="media.url" :alt="media.title" loading="lazy" />
				</a>
			</div>

			<!-- UI Overlay (fixed position) -->
			<div class="explore__ui">
				<!-- Back link -->
				<RouterLink
					:to="`/category/${encodeURIComponent(routeTitle)}`"
					class="explore__back"
				>
					Exit
				</RouterLink>

					<!-- Category Members Carousel -->
				<div class="explore__carousel">
					<div class="explore__carousel-track" ref="carouselTrack">
						<button
							v-for="(member, index) in categoryMembers"
							:key="member.pageid"
							:class="['explore__carousel-item', { 'explore__carousel-item--active': index === activeIndex }]"
							@click="setActiveArticle(index)"
							:title="member.title"
						>
							<img
								v-if="member.thumbnail"
								:src="member.thumbnail.url"
								:alt="member.title"
							/>
							<span v-else class="explore__carousel-placeholder">{{ member.title.charAt(0) }}</span>
						</button>
					</div>
				</div>

				<!-- Hint -->
				<div class="explore__hint">
					← → articles · ↓ explore · ↑ back
				</div>
			</div>
		</div>
	</div>
</template>

<script>
import { ref, computed, watch, reactive, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import { CdxProgressBar, CdxMessage } from '@wikimedia/codex';
import { getCategoryPageData } from '@/services/categories';
import {
	getExploreData,
	getArticleImages,
	getArticleExtract,
	getArticleCategories,
	getRelatedCategories
} from '@/services/explore';

export default {
	name: 'CategoryExploreView',
	components: {
		RouterLink,
		CdxProgressBar,
		CdxMessage
	},
	setup() {
		const route = useRoute();
		const router = useRouter();

		const status = ref( 'loading' );
		const error = ref( '' );

		// Refs
		const viewport = ref( null );
		const carouselTrack = ref( null );

		// Swipe state
		const swipeStartX = ref( 0 );
		const swipeStartY = ref( 0 );
		const isSwiping = ref( false );

		// Category data
		const categoryData = ref( null );
		const exploreData = ref( null );

		// Active article state
		const activeIndex = ref( 0 );
		const articleImages = ref( [] );
		const articleExtract = ref( '' );

		// Vertical navigation state
		const relatedCategories = ref( { upCategories: [], downCategories: [], hasUp: false, hasDown: false } );
		const categoryHistory = ref( [] ); // Stack of visited categories for going back
		const isTransitioning = ref( false ); // Prevent rapid transitions

		// Store parent/subcategories for recomputing related categories
		const storedParentCats = ref( [] );
		const storedSubcats = ref( [] );

		// Cache for article categories (articleTitle -> categories array)
		const articleCategoriesCache = ref( new Map() );

		// Pre-fetch cache for next category
		const prefetchCache = ref( new Map() ); // Map of categoryTitle -> { categoryData, exploreData, relatedCategories }

		// Route handling
		const routeTitle = computed( () => route.params.title || '' );

		const categoryTitle = computed( () => {
			return decodeURIComponent( routeTitle.value ).replace( /_/g, ' ' );
		} );

		// Category members (only these appear in carousel)
		const categoryMembers = computed( () => {
			return categoryData.value?.members?.slice( 0, 20 ) || [];
		} );

		const activeArticle = computed( () => {
			return categoryMembers.value[ activeIndex.value ] || null;
		} );

		const commonsMedia = computed( () => {
			return exploreData.value?.commonsMedia || [];
		} );

		// First paragraph only
		const firstParagraph = computed( () => {
			if ( !articleExtract.value ) {
				return activeArticle.value?.extract || '';
			}
			const text = articleExtract.value;
			const firstBreak = text.indexOf( '\n\n' );
			if ( firstBreak > 0 && firstBreak < 500 ) {
				return text.slice( 0, firstBreak );
			}
			const sentences = text.match( /[^.!?]+[.!?]+/g ) || [];
			let result = '';
			for ( const sentence of sentences ) {
				if ( result.length + sentence.length > 400 ) {
					break;
				}
				result += sentence;
			}
			return result || text.slice( 0, 350 );
		} );

		// Position calculations for scattered layout
		// Hero is larger and more centered for visual prominence
		const positions = reactive( {
			title: { left: '50%', top: '6%', transform: 'translateX(-50%)', zIndex: 20 },
			hero: { left: '8%', top: '15%', zIndex: 10 },
			article: { left: '55%', top: '28%', zIndex: 15 }
		} );

		// Random offsets that get recalculated for each carousel item
		// Each entry has { x, y } offsets for images and commons
		const randomOffsets = ref( {
			images: [],
			commons: [],
			hero: { x: 0, y: 0 },
			article: { x: 0, y: 0 }
		} );

		// Generate new random offsets when switching carousel items
		const generateRandomOffsets = () => {
			const imageOffsets = [];
			const commonsOffsets = [];

			// Generate offsets for up to 8 images
			for ( let i = 0; i < 8; i++ ) {
				imageOffsets.push( {
					x: ( Math.random() - 0.5 ) * 25, // ±12.5% variance
					y: ( Math.random() - 0.5 ) * 25,
					scale: 0.6 + Math.random() * 0.9 // 0.6 to 1.5 scale
				} );
			}

			// Generate offsets for up to 10 commons images
			for ( let i = 0; i < 10; i++ ) {
				commonsOffsets.push( {
					x: ( Math.random() - 0.5 ) * 20, // ±10% variance
					y: ( Math.random() - 0.5 ) * 20,
					scale: 0.5 + Math.random() * 1.2 // 0.5 to 1.7 scale
				} );
			}

			randomOffsets.value = {
				images: imageOffsets,
				commons: commonsOffsets,
				hero: {
					x: ( Math.random() - 0.5 ) * 8, // ±4% for hero
					y: ( Math.random() - 0.5 ) * 8
				},
				article: {
					x: ( Math.random() - 0.5 ) * 10, // ±5% for article
					y: ( Math.random() - 0.5 ) * 8
				}
			};
		};

		// Generate initial offsets
		generateRandomOffsets();

		// Base image positions - spread out, avoiding text areas
		const baseImagePositions = [
			{ left: -8, top: 68, zIndex: 5 },
			{ left: 12, top: 82, zIndex: 4 },
			{ left: 85, top: 10, zIndex: 5 },
			{ left: 88, top: 58, zIndex: 4 },
			{ left: -15, top: 38, zIndex: 3 },
			{ left: 68, top: 78, zIndex: 5 }
		];

		// Image positions with random variation
		const getImagePosition = ( index ) => {
			const base = baseImagePositions[ index ] || { left: 50, top: 50, zIndex: 3 };
			const offset = randomOffsets.value.images[ index ] || { x: 0, y: 0, scale: 1 };
			return {
				left: `${ base.left + offset.x }%`,
				top: `${ base.top + offset.y }%`,
				zIndex: base.zIndex,
				'--random-scale': offset.scale || 1
			};
		};

		// Base commons positions - scattered at edges
		const baseCommonsPositions = [
			{ left: -25, top: 5, zIndex: 2 },
			{ left: 108, top: 15, zIndex: 2 },
			{ left: -28, top: 62, zIndex: 2 },
			{ left: 112, top: 52, zIndex: 2 },
			{ left: 22, top: -15, zIndex: 2 },
			{ left: 52, top: 92, zIndex: 2 },
			{ left: -20, top: -12, zIndex: 1 },
			{ left: 105, top: 85, zIndex: 1 }
		];

		// Commons positions with random variation
		const getCommonsPosition = ( index ) => {
			const base = baseCommonsPositions[ index ] || { left: 50, top: 50, zIndex: 1 };
			const offset = randomOffsets.value.commons[ index ] || { x: 0, y: 0, scale: 1 };
			return {
				left: `${ base.left + offset.x }%`,
				top: `${ base.top + offset.y }%`,
				zIndex: base.zIndex,
				'--random-scale': offset.scale || 1
			};
		};

		// Dynamic hero/article positions with random offsets
		const heroPosition = computed( () => {
			const offset = randomOffsets.value.hero;
			return {
				left: `${ 8 + offset.x }%`,
				top: `${ 15 + offset.y }%`,
				zIndex: 10
			};
		} );

		const articlePosition = computed( () => {
			const offset = randomOffsets.value.article;
			return {
				left: `${ 55 + offset.x }%`,
				top: `${ 28 + offset.y }%`,
				zIndex: 15
			};
		} );

		// Swipe handlers for horizontal navigation
		const onSwipeStart = ( e ) => {
			// Ignore if clicking on interactive elements
			if ( e.target.closest( 'a' ) || e.target.closest( 'button' ) || e.target.closest( '.explore__carousel' ) ) {
				return;
			}

			const clientX = e.touches ? e.touches[ 0 ].clientX : e.clientX;
			const clientY = e.touches ? e.touches[ 0 ].clientY : e.clientY;

			swipeStartX.value = clientX;
			swipeStartY.value = clientY;
			isSwiping.value = true;
		};

		const onSwipeMove = ( e ) => {
			// Allow default for carousel scrolling
			if ( e.target.closest( '.explore__carousel' ) ) {
				return;
			}
		};

		const onSwipeEnd = ( e ) => {
			if ( !isSwiping.value ) {
				return;
			}

			// Ignore if ending on interactive elements
			if ( e.target.closest( 'a' ) || e.target.closest( 'button' ) || e.target.closest( '.explore__carousel' ) ) {
				isSwiping.value = false;
				return;
			}

			const clientX = e.changedTouches ? e.changedTouches[ 0 ].clientX : e.clientX;
			const clientY = e.changedTouches ? e.changedTouches[ 0 ].clientY : e.clientY;

			const deltaX = clientX - swipeStartX.value;
			const deltaY = clientY - swipeStartY.value;

			const minSwipeDistance = 50;
			const absX = Math.abs( deltaX );
			const absY = Math.abs( deltaY );

			// Horizontal swipe - navigate between articles
			if ( absX > minSwipeDistance && absX > absY * 1.5 ) {
				if ( deltaX < 0 ) {
					goToNext();
				} else {
					goToPrev();
				}
			}
			// Vertical swipe - navigate between categories
			else if ( absY > minSwipeDistance && absY > absX * 1.5 ) {
				if ( deltaY < 0 ) {
					// Swipe up - go to related/subcategory (down in hierarchy)
					navigateCategoryDown();
				} else {
					// Swipe down - go to parent category (up in hierarchy)
					navigateCategoryUp();
				}
			}

			isSwiping.value = false;
		};

		// Check if we can go back in history
		const canGoBack = computed( () => categoryHistory.value.length > 0 );

		// Get the previous category title from history
		const previousCategory = computed( () => {
			if ( categoryHistory.value.length === 0 ) {
				return null;
			}
			return categoryHistory.value[ categoryHistory.value.length - 1 ];
		} );

		// Navigate back to previously-viewed category (up = back in history)
		const navigateCategoryUp = () => {
			if ( isTransitioning.value || !canGoBack.value ) {
				return;
			}

			const prevTitle = categoryHistory.value.pop();
			if ( prevTitle ) {
				isTransitioning.value = true;
				const encodedTitle = encodeURIComponent( prevTitle.replace( / /g, '_' ) );
				router.push( `/category/${ encodedTitle }/explore` );
			}
		};

		// Navigate to a related/subcategory (down = explore deeper)
		const navigateCategoryDown = () => {
			if ( isTransitioning.value || !relatedCategories.value.hasDown ) {
				return;
			}

			const downCat = relatedCategories.value.downCategories[ 0 ];
			if ( downCat ) {
				navigateToCategory( downCat.title );
			}
		};

		// Navigate to a new category (always adds to history)
		const navigateToCategory = ( title ) => {
			if ( isTransitioning.value ) {
				return;
			}

			isTransitioning.value = true;

			// Save current category to history before navigating
			categoryHistory.value.push( categoryTitle.value );

			// Navigate to new category
			const encodedTitle = encodeURIComponent( title.replace( / /g, '_' ) );
			router.push( `/category/${ encodedTitle }/explore` );
		};

		// Navigation functions
		const goToNext = () => {
			if ( activeIndex.value < categoryMembers.value.length - 1 ) {
				setActiveArticle( activeIndex.value + 1 );
			}
		};

		const goToPrev = () => {
			if ( activeIndex.value > 0 ) {
				setActiveArticle( activeIndex.value - 1 );
			}
		};

		// Set active article
		const setActiveArticle = ( index ) => {
			if ( index === activeIndex.value || index < 0 || index >= categoryMembers.value.length ) {
				return;
			}
			activeIndex.value = index;

			// Scroll carousel to show active item
			if ( carouselTrack.value ) {
				const item = carouselTrack.value.children[ index ];
				if ( item ) {
					item.scrollIntoView( { behavior: 'smooth', inline: 'center', block: 'nearest' } );
				}
			}
		};

		// Fetch derivative content for active article
		const fetchArticleDerivatives = async () => {
			const article = activeArticle.value;
			if ( !article ) {
				return;
			}

			const [ images, extract ] = await Promise.all( [
				getArticleImages( article.title, 6 ),
				getArticleExtract( article.title )
			] );

			articleImages.value = images;
			articleExtract.value = extract || '';
		};

		// Pre-fetch a category's data in the background
		const prefetchCategory = async ( categoryTitle ) => {
			// Don't re-fetch if already cached
			if ( prefetchCache.value.has( categoryTitle ) ) {
				return;
			}

			try {
				const catData = await getCategoryPageData( categoryTitle );
				const wikidataId = catData?.metadata?.wikidataId || null;
				const members = catData?.members || [];

				const [ expData, relCats ] = await Promise.all( [
					getExploreData( categoryTitle, wikidataId, members ),
					getRelatedCategories(
						categoryTitle,
						catData?.parentCategories || [],
						catData?.subcategories || []
					)
				] );

				// Store in cache
				prefetchCache.value.set( categoryTitle, {
					categoryData: catData,
					exploreData: expData,
					relatedCategories: relCats
				} );
			} catch ( e ) {
				// Silently fail - prefetch is best-effort
				console.warn( 'Prefetch failed for:', categoryTitle, e );
			}
		};

		// Prefetch the next "down" category after current page loads
		const prefetchNextCategory = () => {
			if ( relatedCategories.value.hasDown ) {
				const nextCat = relatedCategories.value.downCategories[ 0 ];
				if ( nextCat ) {
					// Run in background without awaiting
					prefetchCategory( nextCat.title );
				}
			}
		};

		// Update related categories based on active article
		const updateRelatedCategoriesForArticle = async () => {
			const article = activeArticle.value;
			if ( !article ) {
				return;
			}

			// Check cache first
			let artCategories = articleCategoriesCache.value.get( article.title );

			if ( !artCategories ) {
				// Fetch article categories
				artCategories = await getArticleCategories( article.title, 15 );
				articleCategoriesCache.value.set( article.title, artCategories );
			}

			// Recompute related categories with article context
			if ( artCategories.length > 0 ) {
				relatedCategories.value = await getRelatedCategories(
					categoryTitle.value,
					storedParentCats.value,
					storedSubcats.value,
					artCategories
				);

				// Prefetch the new top "down" category
				prefetchNextCategory();
			}
		};

		// Data fetching
		const fetchData = async () => {
			const title = route.params.title;
			if ( !title ) {
				return;
			}

			const decodedTitle = decodeURIComponent( title ).replace( /_/g, ' ' );

			// Check if we have pre-fetched data for this category
			const cached = prefetchCache.value.get( decodedTitle );

			status.value = 'loading';
			error.value = '';
			activeIndex.value = 0;
			articleImages.value = [];
			articleExtract.value = '';
			isTransitioning.value = false;

			try {
				if ( cached ) {
					// Use cached data
					categoryData.value = cached.categoryData;
					exploreData.value = cached.exploreData;
					relatedCategories.value = cached.relatedCategories;
					storedParentCats.value = cached.categoryData?.parentCategories || [];
					storedSubcats.value = cached.categoryData?.subcategories || [];

					// Clear from cache after use
					prefetchCache.value.delete( decodedTitle );
				} else {
					// Fetch fresh data
					categoryData.value = await getCategoryPageData( decodedTitle );

					const wikidataId = categoryData.value?.metadata?.wikidataId || null;
					const members = categoryData.value?.members || [];

					exploreData.value = await getExploreData( decodedTitle, wikidataId, members );

					// Store parent/subcategories for later recomputation
					storedParentCats.value = categoryData.value?.parentCategories || [];
					storedSubcats.value = categoryData.value?.subcategories || [];

					// Fetch related categories for vertical navigation (initial load, no article context)
					relatedCategories.value = await getRelatedCategories(
						decodedTitle,
						storedParentCats.value,
						storedSubcats.value,
						[] // No article categories yet
					);
				}

				// Clear article categories cache for new category
				articleCategoriesCache.value.clear();

				status.value = 'ready';

				await fetchArticleDerivatives();

				// Update related categories based on the first active article
				await updateRelatedCategoriesForArticle();

				// Prefetch next category in the background
				prefetchNextCategory();
			} catch ( e ) {
				console.error( 'Failed to fetch explore data:', e );
				error.value = e.message || 'Failed to load explore view';
				status.value = 'error';
			}
		};

		watch( activeIndex, () => {
			generateRandomOffsets();
			fetchArticleDerivatives();
			updateRelatedCategoriesForArticle();
		} );

		watch( () => route.params.title, fetchData, { immediate: true } );

		// Keyboard navigation
		const onKeyDown = ( e ) => {
			if ( e.key === 'ArrowLeft' ) {
				goToPrev();
			} else if ( e.key === 'ArrowRight' ) {
				goToNext();
			} else if ( e.key === 'ArrowUp' ) {
				e.preventDefault();
				navigateCategoryUp();
			} else if ( e.key === 'ArrowDown' ) {
				e.preventDefault();
				navigateCategoryDown();
			}
		};

		onMounted( () => {
			window.addEventListener( 'keydown', onKeyDown );
		} );

		onUnmounted( () => {
			window.removeEventListener( 'keydown', onKeyDown );
		} );

		return {
			status,
			error,
			viewport,
			carouselTrack,
			routeTitle,
			categoryTitle,
			categoryMembers,
			activeIndex,
			activeArticle,
			articleImages,
			firstParagraph,
			commonsMedia,
			positions,
			heroPosition,
			articlePosition,
			getImagePosition,
			getCommonsPosition,
			onSwipeStart,
			onSwipeMove,
			onSwipeEnd,
			setActiveArticle,
			// Vertical navigation
			relatedCategories,
			isTransitioning,
			canGoBack,
			previousCategory,
			navigateCategoryUp,
			navigateCategoryDown,
			navigateToCategory
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.explore {
	--bg-dark: #0d0d0d;
	--bg-card: rgba( 13, 13, 13, 0.85 );
	--text-primary: #fff;
	--text-secondary: rgba( 255, 255, 255, 0.7 );
	--text-muted: rgba( 255, 255, 255, 0.4 );
	--link-color: #3246FF;
	--dot-color: rgba( 255, 255, 255, 0.5 );
}

.explore {
	position: fixed;
	inset: 0;
	background: var( --bg-dark );
	overflow: hidden;

	&__loading {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		color: var( --text-secondary );
	}

	&__loading-content {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: @spacing-100;

		:deep( .cdx-progress-bar ) {
			width: 200px;
		}
	}

	&__error {
		padding: @spacing-200;
	}

	// Viewport
	&__viewport {
		position: relative;
		width: 100%;
		height: 100%;
		user-select: none;
		overflow: hidden;
		touch-action: pan-y;
		transition: opacity 0.3s ease, transform 0.3s ease;

		&--transitioning {
			opacity: 0.5;
			transform: scale( 0.98 );
			pointer-events: none;
		}
	}

	// Dot grid background
	&__grid {
		position: absolute;
		inset: 0;
		background-image: radial-gradient( circle, var( --dot-color ) 1px, transparent 1px );
		background-size: 32px 32px;
		pointer-events: none;
	}

	// Content blocks - z-index layering ensures text above images
	&__title-block,
	&__hero-block,
	&__article-block,
	&__image-block,
	&__commons-block {
		position: absolute;
		pointer-events: auto;
	}

	// Z-index layers (inline styles also set these, but defaults here)
	&__title-block {
		z-index: 20;
	}

	&__article-block {
		z-index: 15;
	}

	&__hero-block {
		z-index: 10;
	}

	&__image-block {
		z-index: 5;
	}

	&__commons-block {
		z-index: 2;
	}

	// Title
	&__title-block {
		text-align: center;
		animation: title-fade-in 0.5s ease-out backwards;
	}

	@keyframes title-fade-in {
		from {
			opacity: 0;
			transform: translateX( -50% ) translateY( -10px );
		}
		to {
			opacity: 1;
			transform: translateX( -50% ) translateY( 0 );
		}
	}

	&__title-label {
		display: block;
		font-size: @font-size-small;
		color: var( --text-muted );
		text-transform: uppercase;
		letter-spacing: 2px;
		margin-bottom: @spacing-50;
	}

	&__title {
		font-family: @font-family-monospace;
		font-size: clamp( 1.5rem, 5vw, 3.5rem );
		font-weight: @font-weight-bold;
		color: var( --text-primary );
		margin: 0;
		line-height: 1.1;
		border-bottom: unset;
	}

	// Hero image - larger and more prominent
	&__hero-block {
		width: clamp( 320px, 58vw, 780px );
		animation: hero-fade-in 0.6s ease-out backwards;

		@media ( max-width: @max-width-breakpoint-mobile ) {
			width: 75vw;
			left: 8% !important;
			top: 20% !important;
		}
	}

	&__hero-image {
		width: 100%;
		height: auto;
		display: block;
		transition: transform 0.5s ease;
	}

	@keyframes hero-fade-in {
		from {
			opacity: 0;
			transform: scale( 0.95 );
		}
		to {
			opacity: 1;
			transform: scale( 1 );
		}
	}

	// Article block
	&__article-block {
		width: clamp( 250px, 35vw, 400px );
		background: var( --bg-card );
		backdrop-filter: blur( 12px );
		padding: @spacing-100 @spacing-125;
		animation: article-fade-in 0.7s ease-out 0.15s backwards;

		@media ( max-width: @max-width-breakpoint-mobile ) {
			width: 80vw;
			left: 10% !important;
			top: 45% !important;
		}
	}

	@keyframes article-fade-in {
		from {
			opacity: 0;
			transform: translateY( 15px );
		}
		to {
			opacity: 1;
			transform: translateY( 0 );
		}
	}

	&__article-title {
		font-family: @font-family-monospace;
		font-size: clamp( 1.25rem, 2.5vw, 1.75rem );
		font-weight: @font-weight-bold;
		margin: 0 0 @spacing-75;
		line-height: 1;
		border-bottom: unset;
		background-color: #3246FF;
		display: inline-block;

		a {
			color: var( --text-primary );
			text-decoration: none;

			&:hover {
				color: var( --link-color );
			}
		}
	}

	&__article-text {
		font-family: @font-family-monospace;
		font-size: @font-size-medium;
		line-height: 1.65;
		color: var( --text-primary );
		margin: 0;

		@media ( max-width: @max-width-breakpoint-mobile ) {
			font-size: @font-size-small;
		}
	}

	// Article images
	&__image-block {
		--random-scale: 1;
		width: clamp( 100px, 18vw, 220px );
		animation: image-fade-in 0.8s ease-out backwards, image-float 20s ease-in-out infinite;
		transition: transform 0.3s ease, filter 0.3s ease;
		transform: scale( var( --random-scale ) );

		// Stagger animation delays
		&:nth-child( 1 ) { animation-delay: 0.1s, 0s; }
		&:nth-child( 2 ) { animation-delay: 0.2s, 3s; }
		&:nth-child( 3 ) { animation-delay: 0.3s, 6s; }
		&:nth-child( 4 ) { animation-delay: 0.4s, 9s; }
		&:nth-child( 5 ) { animation-delay: 0.5s, 12s; }
		&:nth-child( 6 ) { animation-delay: 0.6s, 15s; }

		@media ( max-width: @max-width-breakpoint-mobile ) {
			width: 20vw;
			opacity: 0.7;
		}

		&:hover {
			transform: scale( calc( var( --random-scale ) * 1.12 ) );
			filter: brightness( 1.1 );
			animation-play-state: paused;
		}

		img {
			width: 100%;
			height: auto;
			display: block;
		}
	}

	// Commons media
	&__commons-block {
		--random-scale: 1;
		width: clamp( 80px, 12vw, 160px );
		opacity: 0.6;
		animation: image-fade-in 1s ease-out backwards, commons-float 25s ease-in-out infinite;
		transition: opacity 0.3s, transform 0.3s, filter 0.3s;
		transform: scale( var( --random-scale ) );

		// Stagger animation delays
		&:nth-child( 1 ) { animation-delay: 0.3s, 2s; }
		&:nth-child( 2 ) { animation-delay: 0.4s, 5s; }
		&:nth-child( 3 ) { animation-delay: 0.5s, 8s; }
		&:nth-child( 4 ) { animation-delay: 0.6s, 11s; }
		&:nth-child( 5 ) { animation-delay: 0.7s, 14s; }
		&:nth-child( 6 ) { animation-delay: 0.8s, 17s; }
		&:nth-child( 7 ) { animation-delay: 0.9s, 20s; }
		&:nth-child( 8 ) { animation-delay: 1s, 23s; }

		@media ( max-width: @max-width-breakpoint-mobile ) {
			width: 15vw;
			opacity: 0.4;
		}

		&:hover {
			opacity: 1;
			transform: scale( calc( var( --random-scale ) * 1.15 ) );
			filter: brightness( 1.1 );
			animation-play-state: paused;
		}

		img {
			width: 100%;
			height: auto;
			display: block;
		}
	}

	// Keyframe animations
	@keyframes image-fade-in {
		from {
			opacity: 0;
			transform: scale( 0.9 ) translateY( 20px );
		}
		to {
			opacity: 1;
			transform: scale( 1 ) translateY( 0 );
		}
	}

	@keyframes image-float {
		0%, 100% {
			transform: translate( 0, 0 ) rotate( 0deg );
		}
		25% {
			transform: translate( 8px, -6px ) rotate( 0.5deg );
		}
		50% {
			transform: translate( -4px, 4px ) rotate( -0.3deg );
		}
		75% {
			transform: translate( 6px, 8px ) rotate( 0.4deg );
		}
	}

	@keyframes commons-float {
		0%, 100% {
			transform: translate( 0, 0 ) rotate( 0deg );
		}
		33% {
			transform: translate( -10px, 6px ) rotate( -0.5deg );
		}
		66% {
			transform: translate( 5px, -8px ) rotate( 0.3deg );
		}
	}

	// Respect reduced motion preference
	@media ( prefers-reduced-motion: reduce ) {
		&__title-block,
		&__hero-block,
		&__article-block,
		&__image-block,
		&__commons-block {
			animation: none;
		}
	}

	// UI Overlay
	&__ui {
		position: fixed;
		inset: 0;
		pointer-events: none;
		z-index: 100;
	}

	&__back {
		position: absolute;
		top: @spacing-75;
		left: @spacing-75;
		padding: @spacing-50 @spacing-100;
		background: var( --bg-card );
		backdrop-filter: blur( 10px );
		color: var( --text-secondary );
		text-decoration: none;
		font-size: @font-size-small;
		font-weight: @font-weight-semi-bold;
		pointer-events: auto;
		transition: color 0.15s;

		&:hover {
			color: var( --text-primary );
		}
	}

	// Carousel
	&__carousel {
		position: absolute;
		bottom: 0;
		left: 0;
		right: 0;
		background: linear-gradient( to top, var( --bg-dark ) 0%, transparent 100% );
		padding: @spacing-150 @spacing-75 @spacing-75;
		pointer-events: auto;
	}

	&__carousel-track {
		display: flex;
		gap: @spacing-50;
		overflow-x: auto;
		padding: @spacing-50 @spacing-50;
		scroll-snap-type: x mandatory;
		-webkit-overflow-scrolling: touch;

		&::-webkit-scrollbar {
			display: none;
		}

		scrollbar-width: none;
	}

	&__carousel-item {
		flex: 0 0 auto;
		width: 56px;
		height: 56px;
		padding: 0;
		border: 2px solid transparent;
		background: var( --bg-card );
		cursor: pointer;
		overflow: hidden;
		scroll-snap-align: center;
		transition: border-color 0.15s, transform 0.15s;

		@media ( max-width: @max-width-breakpoint-mobile ) {
			width: 48px;
			height: 48px;
		}

		&:hover {
			border-color: rgba( 255, 255, 255, 0.3 );
			transform: scale( 1.05 );
		}

		&--active {
			border-color: var( --link-color );
		}

		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}
	}

	&__carousel-placeholder {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		font-size: @font-size-large;
		color: var( --text-muted );
		background: rgba( 255, 255, 255, 0.05 );
	}

	&__hint {
		position: absolute;
		bottom: @spacing-75;
		right: @spacing-75;
		font-size: @font-size-x-small;
		color: var( --text-muted );
		pointer-events: none;

		@media ( max-width: @max-width-breakpoint-mobile ) {
			display: none;
		}
	}
}
</style>
