<template>
	<section class="featured-carousel">
		<header class="featured-carousel__header">
			<h2 class="featured-carousel__title">Discover</h2>
			<p class="featured-carousel__subtitle">
				Swipe to explore related content
			</p>
		</header>

		<div v-if="loading" class="featured-carousel__loading">
			<CdxProgressBar />
		</div>

		<div
			v-else
			class="featured-carousel__track"
			ref="trackRef"
			@scroll="onScroll"
		>
			<FeaturedCard
				v-for="(article, index) in articles"
				:key="article.pageid"
				:article="article"
				:index="index"
				@image-loaded="onImageLoaded"
			/>
		</div>

		<!-- Dot indicators -->
		<div v-if="articles.length > 1" class="featured-carousel__indicators">
			<button
				v-for="(_, index) in articles"
				:key="index"
				:class="[ 'featured-carousel__dot', { 'featured-carousel__dot--active': index === activeIndex } ]"
				:aria-label="`Go to slide ${index + 1}`"
				@click="scrollToIndex( index )"
			/>
		</div>
	</section>
</template>

<script>
import { ref, onMounted, onUnmounted } from 'vue';
import { CdxProgressBar } from '@wikimedia/codex';
import FeaturedCard from './FeaturedCard.vue';

export default {
	name: 'FeaturedCarousel',
	components: {
		CdxProgressBar,
		FeaturedCard
	},
	props: {
		articles: {
			type: Array,
			required: true
		},
		loading: {
			type: Boolean,
			default: false
		}
	},
	emits: [ 'color-extracted' ],
	setup( props, { emit } ) {
		const trackRef = ref( null );
		const activeIndex = ref( 0 );
		let scrollTimeout = null;
		let firstImageLoaded = false;

		const onScroll = () => {
			if ( scrollTimeout ) {
				clearTimeout( scrollTimeout );
			}

			scrollTimeout = setTimeout( () => {
				if ( !trackRef.value ) {
					return;
				}

				const track = trackRef.value;
				const scrollLeft = track.scrollLeft;
				const cardWidth = track.firstElementChild?.offsetWidth || 1;
				const gap = 16; // Match CSS gap
				const index = Math.round( scrollLeft / ( cardWidth + gap ) );
				activeIndex.value = Math.max( 0, Math.min( index, props.articles.length - 1 ) );
			}, 50 );
		};

		const scrollToIndex = ( index ) => {
			if ( !trackRef.value ) {
				return;
			}

			const track = trackRef.value;
			const cardWidth = track.firstElementChild?.offsetWidth || 0;
			const gap = 16;
			const scrollLeft = index * ( cardWidth + gap );

			track.scrollTo( {
				left: scrollLeft,
				behavior: 'smooth'
			} );

			activeIndex.value = index;
		};

		const onImageLoaded = ( data ) => {
			// Emit color extraction event for the first visible image
			if ( !firstImageLoaded && data.index === 0 && data.url ) {
				firstImageLoaded = true;
				emit( 'color-extracted', data.url );
			}
		};

		onMounted( () => {
			// Set up intersection observer for better performance
			if ( trackRef.value && 'IntersectionObserver' in window ) {
				const observer = new IntersectionObserver(
					( entries ) => {
						entries.forEach( ( entry ) => {
							if ( entry.isIntersecting ) {
								const index = Array.from( trackRef.value.children ).indexOf( entry.target );
								if ( index >= 0 ) {
									activeIndex.value = index;
								}
							}
						} );
					},
					{
						root: trackRef.value,
						threshold: 0.6
					}
				);

				Array.from( trackRef.value.children ).forEach( ( child ) => {
					observer.observe( child );
				} );
			}
		} );

		onUnmounted( () => {
			if ( scrollTimeout ) {
				clearTimeout( scrollTimeout );
			}
		} );

		return {
			trackRef,
			activeIndex,
			onScroll,
			scrollToIndex,
			onImageLoaded
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.featured-carousel {
	padding: @spacing-100 0;

	&__header {
		padding: 0 @spacing-100;
		margin-bottom: @spacing-100;
	}

	&__title {
		font-size: @font-size-xx-large;
		font-family: @font-family-serif;
		font-weight: @font-weight-bold;
		margin: 0 0 @spacing-25;
		color: @color-base;
	}

	&__subtitle {
		font-size: @font-size-medium;
		color: @color-subtle;
		margin: 0;
	}

	&__loading {
		display: flex;
		justify-content: center;
		padding: @spacing-200 @spacing-100;

		:deep( .cdx-progress-bar ) {
			width: 200px;
		}
	}

	&__track {
		display: flex;
		gap: @spacing-100;
		overflow-x: auto;
		scroll-snap-type: x mandatory;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
		padding: @spacing-50 @spacing-100 @spacing-100;

		&::-webkit-scrollbar {
			display: none;
		}

		// Add padding at the end for last card visibility
		&::after {
			content: '';
			flex: 0 0 @spacing-50;
		}
	}

	&__indicators {
		display: flex;
		justify-content: center;
		gap: @spacing-50;
		margin-top: @spacing-100;
		padding: 0 @spacing-100;
	}

	&__dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		border: none;
		padding: 0;
		background: @background-color-neutral;
		cursor: pointer;
		transition: all 0.2s ease;

		&:hover {
			background: @color-subtle;
		}

		&--active {
			width: 24px;
			border-radius: 4px;
			background: @color-progressive;
		}
	}
}

// Dark mode
.app--dark .featured-carousel {
	&__title {
		color: @color-base;
	}

	&__dot {
		background: @background-color-neutral;

		&--active {
			background: @color-progressive;
		}
	}
}
</style>
