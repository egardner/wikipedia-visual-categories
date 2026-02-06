<template>
	<section class="commons-media">
		<header class="commons-media__header">
			<h2 class="commons-media__title">
				From Wikimedia Commons
			</h2>
			<p v-if="categoryName" class="commons-media__subtitle">
				Images from <a
					:href="`https://commons.wikimedia.org/wiki/Category:${encodeURIComponent(categoryName)}`"
					target="_blank"
					rel="noopener"
				>{{ categoryName }}</a>
			</p>
		</header>

		<div class="commons-media__grid">
			<a
				v-for="(item, index) in displayedMedia"
				:key="item.pageid"
				:href="item.originalUrl"
				target="_blank"
				rel="noopener"
				class="commons-media__item"
				:style="{ animationDelay: `${index * 30}ms` }"
			>
				<div class="commons-media__image-wrapper">
					<img
						:src="item.url"
						:alt="item.title"
						loading="lazy"
					/>
				</div>
				<div class="commons-media__info">
					<span class="commons-media__item-title">{{ item.title }}</span>
					<span v-if="item.license" class="commons-media__license">
						{{ item.license }}
					</span>
				</div>
			</a>
		</div>

		<button
			v-if="media.length > initialCount && !showAll"
			class="commons-media__show-more"
			@click="showAll = true"
		>
			Show {{ media.length - initialCount }} more images
		</button>
	</section>
</template>

<script>
import { ref, computed } from 'vue';

export default {
	name: 'CommonsMediaGrid',
	props: {
		media: {
			type: Array,
			required: true
		},
		categoryName: {
			type: String,
			default: null
		},
		initialCount: {
			type: Number,
			default: 12
		}
	},
	setup( props ) {
		const showAll = ref( false );

		const displayedMedia = computed( () => {
			if ( showAll.value ) {
				return props.media;
			}
			return props.media.slice( 0, props.initialCount );
		} );

		return {
			showAll,
			displayedMedia
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.commons-media {
	padding: @spacing-150 @spacing-100;

	&__header {
		margin-bottom: @spacing-100;
	}

	&__title {
		font-size: @font-size-x-large;
		font-weight: @font-weight-semi-bold;
		margin: 0 0 @spacing-25;
		color: @color-base;
	}

	&__subtitle {
		font-size: @font-size-medium;
		color: @color-subtle;
		margin: 0;

		a {
			color: @color-progressive;
		}
	}

	&__grid {
		display: grid;
		grid-template-columns: repeat( 2, 1fr );
		gap: @spacing-75;

		// Tablet
		@media ( min-width: @min-width-breakpoint-tablet ) {
			grid-template-columns: repeat( 3, 1fr );
			gap: @spacing-100;
		}

		// Desktop
		@media ( min-width: 1024px ) {
			grid-template-columns: repeat( 4, 1fr );
		}
	}

	&__item {
		display: flex;
		flex-direction: column;
		border-radius: @border-radius-base;
		overflow: hidden;
		background: @background-color-neutral-subtle;
		text-decoration: none;
		color: inherit;
		animation: item-fade-in 0.3s ease-out backwards;
		transition: transform 0.2s ease, box-shadow 0.2s ease;

		@keyframes item-fade-in {
			from {
				opacity: 0;
				transform: translateY( 10px );
			}
			to {
				opacity: 1;
				transform: translateY( 0 );
			}
		}

		&:hover {
			transform: translateY( -4px );
			box-shadow: @box-shadow-drop-medium;

			.commons-media__image-wrapper img {
				transform: scale( 1.05 );
			}
		}
	}

	&__image-wrapper {
		aspect-ratio: 1;
		overflow: hidden;
		background: @background-color-neutral;

		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
			transition: transform 0.3s ease;
		}
	}

	&__info {
		padding: @spacing-50 @spacing-75;
		display: flex;
		flex-direction: column;
		gap: @spacing-25;
	}

	&__item-title {
		font-size: @font-size-small;
		font-weight: @font-weight-semi-bold;
		color: @color-base;
		display: -webkit-box;
		-webkit-line-clamp: 1;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	&__license {
		font-size: @font-size-x-small;
		color: @color-subtle;
	}

	&__show-more {
		display: block;
		width: 100%;
		margin-top: @spacing-100;
		padding: @spacing-75 @spacing-100;
		background: @background-color-neutral-subtle;
		border: @border-subtle;
		border-radius: @border-radius-base;
		color: @color-progressive;
		font-size: @font-size-medium;
		font-weight: @font-weight-semi-bold;
		cursor: pointer;
		transition: background-color 0.15s;

		&:hover {
			background: @background-color-progressive-subtle;
		}
	}
}

// Dark mode
.app--dark .commons-media {
	&__item {
		background: @background-color-neutral;
	}

	&__show-more {
		background: @background-color-neutral;
		border-color: @border-color-muted;
	}
}
</style>
