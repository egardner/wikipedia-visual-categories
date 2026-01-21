<template>
	<RouterLink
		:to="`/wiki/${encodeURIComponent(article.title.replace(/ /g, '_'))}`"
		class="featured-card"
		:style="cardStyle"
	>
		<div v-if="article.thumbnail" class="featured-card__image">
			<img
				:src="article.thumbnail.url"
				:alt="article.title"
				loading="lazy"
				@load="onImageLoad"
				ref="imageRef"
			/>
		</div>
		<div class="featured-card__overlay">
			<div class="featured-card__content">
				<div v-if="interestingCategories.length" class="featured-card__tags">
					<span
						v-for="category in interestingCategories"
						:key="category"
						class="featured-card__tag"
					>
						{{ category }}
					</span>
				</div>
				<h3 class="featured-card__title">{{ article.title }}</h3>
				<p v-if="article.description" class="featured-card__description">
					{{ article.description }}
				</p>
				<p v-else-if="article.extract" class="featured-card__extract">
					{{ article.extract }}
				</p>
				<div v-if="article.source === 'morelike'" class="featured-card__badge">
					Related
				</div>
			</div>
		</div>
	</RouterLink>
</template>

<script>
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { filterInterestingCategories } from '@/services/explore';

export default {
	name: 'FeaturedCard',
	components: {
		RouterLink
	},
	props: {
		article: {
			type: Object,
			required: true
		},
		index: {
			type: Number,
			default: 0
		}
	},
	emits: [ 'image-loaded' ],
	setup( props, { emit } ) {
		const imageRef = ref( null );

		const interestingCategories = computed( () => {
			if ( !props.article.categories ) {
				return [];
			}
			return filterInterestingCategories( props.article.categories, 3 );
		} );

		const cardStyle = computed( () => {
			// Add slight delay animation based on index
			return {
				animationDelay: `${ props.index * 50 }ms`
			};
		} );

		const onImageLoad = ( event ) => {
			emit( 'image-loaded', {
				url: props.article.thumbnail?.url,
				element: event.target,
				index: props.index
			} );
		};

		return {
			imageRef,
			interestingCategories,
			cardStyle,
			onImageLoad
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.featured-card {
	position: relative;
	display: flex;
	flex-direction: column;
	justify-content: flex-end;
	border-radius: 16px;
	overflow: hidden;
	text-decoration: none;
	color: @color-inverted-fixed;
	background: @background-color-neutral;
	// Mobile-first: full viewport width minus padding
	flex: 0 0 calc( 100vw - @spacing-150 );
	height: 420px;
	scroll-snap-align: center;
	animation: card-fade-in 0.4s ease-out backwards;

	@keyframes card-fade-in {
		from {
			opacity: 0;
			transform: scale( 0.95 );
		}
		to {
			opacity: 1;
			transform: scale( 1 );
		}
	}

	// Tablet
	@media ( min-width: @min-width-breakpoint-tablet ) {
		flex: 0 0 340px;
		height: 450px;
	}

	// Desktop
	@media ( min-width: 1024px ) {
		flex: 0 0 380px;
		height: 480px;
	}

	&:hover {
		.featured-card__image img {
			transform: scale( 1.05 );
		}
	}

	&__image {
		position: absolute;
		inset: 0;
		overflow: hidden;

		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
			transition: transform 0.4s ease;
		}
	}

	&__overlay {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		height: 100%;
		padding: @spacing-100;
		background: linear-gradient(
			to top,
			rgba( 0, 0, 0, 0.9 ) 0%,
			rgba( 0, 0, 0, 0.7 ) 30%,
			rgba( 0, 0, 0, 0.3 ) 60%,
			transparent 100%
		);
	}

	&__content {
		display: flex;
		flex-direction: column;
		gap: @spacing-50;
	}

	&__tags {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-25;
		margin-bottom: @spacing-25;
	}

	&__tag {
		display: inline-block;
		padding: @spacing-25 @spacing-50;
		background: rgba( 255, 255, 255, 0.15 );
		backdrop-filter: blur( 8px );
		border-radius: @border-radius-pill;
		font-size: 11px;
		font-weight: @font-weight-semi-bold;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: rgba( 255, 255, 255, 0.9 );
	}

	&__title {
		font-size: 1.5rem;
		font-family: @font-family-serif;
		font-weight: @font-weight-bold;
		line-height: @line-height-xxx-small;
		margin: 0;
		color: @color-inverted-fixed;
		text-shadow: 0 2px 4px rgba( 0, 0, 0, 0.3 );
	}

	&__description,
	&__extract {
		font-size: @font-size-small;
		line-height: @line-height-medium;
		margin: 0;
		color: rgba( 255, 255, 255, 0.85 );
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	&__badge {
		position: absolute;
		top: @spacing-100;
		right: @spacing-100;
		padding: @spacing-25 @spacing-75;
		background: rgba( 255, 255, 255, 0.2 );
		backdrop-filter: blur( 8px );
		border-radius: @border-radius-pill;
		font-size: @font-size-x-small;
		font-weight: @font-weight-semi-bold;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		color: @color-inverted-fixed;
	}
}

// Dark mode - cards already have dark overlay, minimal changes needed
.app--dark .featured-card {
	background: @background-color-neutral;
}
</style>
