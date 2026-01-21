<template>
	<div class="article-view">
		<div v-if="status === 'loading'" class="article-view__loading">
			<CdxProgressBar />
			<p>Loading article...</p>
		</div>

		<div v-else-if="status === 'error'" class="article-view__error">
			<CdxMessage type="error">
				{{ error }}
			</CdxMessage>
		</div>

		<template v-else-if="status === 'ready'">
			<div class="article-view__layout">
				<div class="article-view__main">
					<h1 class="article-view__title">{{ pageTitle }}</h1>
					<article
						class="article-view__content mw-body-content mw-parser-output"
						v-html="articleHtml"
						@click="handleLinkClick"
					/>
				</div>
				<aside class="article-view__sidebar">
					<ExplorationPanel :title="pageTitle" />
				</aside>
			</div>
		</template>
	</div>
</template>

<script>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { CdxProgressBar, CdxMessage } from '@wikimedia/codex';
import { getArticle } from '@/services/wikipedia';
import ExplorationPanel from '@/components/ExplorationPanel.vue';

export default {
	name: 'ArticleView',
	components: {
		CdxProgressBar,
		CdxMessage,
		ExplorationPanel
	},
	setup() {
		const route = useRoute();
		const router = useRouter();

		const articleHtml = ref( '' );
		const actualTitle = ref( '' ); // The real title after following redirects
		const status = ref( 'loading' ); // loading | ready | error
		const error = ref( '' );
		const lastFetchedTitle = ref( '' ); // Prevent duplicate fetches after redirect

		// Display the actual title (after redirect resolution)
		const pageTitle = computed( () => {
			return actualTitle.value || decodeURIComponent( route.params.title || '' ).replace( /_/g, ' ' );
		} );

		/**
		 * Fetch and display the article.
		 */
		const fetchArticle = async () => {
			const { title } = route.params;

			if ( !title ) {
				return;
			}

			// Skip if we already fetched this title (prevents duplicate fetch after redirect)
			const normalizedTitle = decodeURIComponent( title ).replace( /_/g, ' ' );
			if ( normalizedTitle === lastFetchedTitle.value ) {
				return;
			}

			status.value = 'loading';
			error.value = '';

			try {
				const result = await getArticle( title );
				articleHtml.value = result.html;
				actualTitle.value = result.title;
				lastFetchedTitle.value = result.title; // Track the actual title we fetched

				// If we were redirected, update the URL to reflect the actual page
				if ( result.redirectedFrom ) {
					const newPath = `/wiki/${ encodeURIComponent( result.title.replace( / /g, '_' ) ) }`;
					router.replace( {
						path: newPath,
						query: route.query
					} );
				}

				status.value = 'ready';
			} catch ( e ) {
				console.error( 'Failed to fetch article:', e );
				error.value = e.message || 'Failed to load article';
				status.value = 'error';
			}
		};

		// Fetch article when route params change
		watch(
			() => route.params.title,
			() => {
				fetchArticle();
			},
			{ immediate: true }
		);

		/**
		 * Handle clicks on article content to intercept internal links.
		 *
		 * @param {Event} event - Click event
		 */
		const handleLinkClick = ( event ) => {
			// Find the closest anchor element (handles clicks on nested elements)
			const link = event.target.closest( 'a' );
			if ( !link ) {
				return;
			}

			const href = link.getAttribute( 'href' );
			if ( !href ) {
				return;
			}

			// Check if this is an internal wiki link
			if ( href.startsWith( '/wiki/' ) ) {
				event.preventDefault();
				// Preserve query params (e.g., color-mode) when navigating
				router.push( {
					path: href,
					query: route.query
				} );
			}
			// External links (https://) will navigate normally
		};

		return {
			articleHtml,
			status,
			error,
			pageTitle,
			handleLinkClick
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.article-view {
	max-width: 1200px;
	margin: 0 auto;
	padding: @spacing-100;

	&__layout {
		display: grid;
		grid-template-columns: 1fr 320px;
		gap: @spacing-150;

		@media ( max-width: @max-width-breakpoint-tablet ) {
			grid-template-columns: 1fr;
		}
	}

	&__main {
		min-width: 0; // Prevent grid blowout
	}

	&__sidebar {
		position: sticky;
		top: @spacing-100;
		align-self: start;
		max-height: calc( 100vh - @spacing-200 );
		overflow-y: auto;

		@media ( max-width: @max-width-breakpoint-tablet ) {
			position: static;
			max-height: none;
			order: -1; // Show above article on mobile
			margin-bottom: @spacing-100;
		}
	}

	&__loading {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: @spacing-100;
		padding: @spacing-200;
		color: @color-subtle;

		:deep( .cdx-progress-bar ) {
			width: 200px;
		}
	}

	&__error {
		padding: @spacing-100;
	}

	&__title {
		font-size: @font-size-xxx-large;
		font-family: @font-family-serif;
		color: @color-base;
		line-height: @line-height-xxx-small;
		margin: 0 0 @spacing-100;
		padding-bottom: @spacing-75;
		border-bottom: @border-subtle;
	}

	&__content {
		line-height: @line-height-medium;

		// Codex Accordion styling
		:deep( .cdx-accordion ) {
			clear: both;

			summary {
				align-items: center;
			}

			.cdx-accordion__header__title {
				font-size: @font-size-xx-large;
				font-weight: @font-weight-normal;
				font-family: @font-family-serif;
				padding: @spacing-50 0;
			}
		}

		:deep( .cdx-accordion + .cdx-accordion ) {
			border-color: @border-color-muted;
		}
	}

	// Mobile skin overrides
	.app--mobile & {
		margin: @spacing-75 auto 0 auto;
	}

	.app--mobile &__title {
		margin-left: @spacing-100;
		margin-right: @spacing-100;
		border-color: @border-color-muted;
	}

	.app--mobile &__content :deep( > section:first-child ) {
		padding-left: @spacing-100;
		padding-right: @spacing-100;
	}
}
</style>
