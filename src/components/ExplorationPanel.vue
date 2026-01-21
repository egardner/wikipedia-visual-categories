<template>
	<div class="exploration-panel">
		<div v-if="status === 'loading'" class="exploration-panel__loading">
			<CdxProgressBar />
			<span>Analyzing article...</span>
		</div>

		<div v-else-if="status === 'error'" class="exploration-panel__error">
			<CdxMessage type="warning" :inline="true">
				Could not load exploration data
			</CdxMessage>
		</div>

		<template v-else-if="status === 'ready'">
			<!-- Article Topics (ML-based) -->
			<section v-if="data.articleTopics.length > 0" class="exploration-panel__section">
				<h3 class="exploration-panel__section-title">Topics</h3>
				<div class="exploration-panel__topics">
					<span
						v-for="topic in data.articleTopics"
						:key="topic.topic"
						class="exploration-panel__topic-chip"
						:style="{ opacity: 0.5 + (topic.score * 0.5) }"
						:title="`Confidence: ${Math.round(topic.score * 100)}%`"
					>
						{{ formatTopic(topic.topic) }}
					</span>
				</div>
			</section>

			<!-- Top Categories for Exploration -->
			<section v-if="topCategories.length > 0" class="exploration-panel__section">
				<h3 class="exploration-panel__section-title">Explore Related</h3>
				<ul class="exploration-panel__categories">
					<li
						v-for="category in topCategories"
						:key="category.title"
						class="exploration-panel__category"
					>
						<RouterLink
							:to="categoryUrl(category.title)"
							class="exploration-panel__category-link"
						>
							<span class="exploration-panel__category-title">
								{{ category.title }}
							</span>
							<span class="exploration-panel__category-meta">
								{{ category.memberCount }} articles
							</span>
						</RouterLink>
						<div
							v-if="category.combinesTopics.length > 0"
							class="exploration-panel__category-tags"
						>
							<span
								v-for="topic in category.combinesTopics.slice(0, 3)"
								:key="topic"
								class="exploration-panel__tag"
							>
								{{ topic }}
							</span>
						</div>
					</li>
				</ul>
			</section>

			<!-- Wikidata Concepts (from P301 main topics) -->
			<section v-if="conceptCategories.length > 0" class="exploration-panel__section">
				<h3 class="exploration-panel__section-title">Concepts</h3>
				<div class="exploration-panel__concepts">
					<a
						v-for="category in conceptCategories"
						:key="category.mainTopicId"
						:href="wikidataUrl(category.mainTopicId)"
						target="_blank"
						rel="noopener"
						class="exploration-panel__concept-link"
						:title="`From category: ${category.title}`"
					>
						{{ category.mainTopic }}
					</a>
				</div>
			</section>

			<!-- Show More Toggle -->
			<div v-if="data.categories.length > 5" class="exploration-panel__toggle">
				<CdxButton
					weight="quiet"
					@click="showAll = !showAll"
				>
					{{ showAll ? 'Show less' : `Show ${data.categories.length - 5} more` }}
				</CdxButton>
			</div>
		</template>
	</div>
</template>

<script>
import { ref, computed, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { CdxProgressBar, CdxMessage, CdxButton } from '@wikimedia/codex';
import { getExplorationData } from '@/services/categories';

export default {
	name: 'ExplorationPanel',
	components: {
		RouterLink,
		CdxProgressBar,
		CdxMessage,
		CdxButton
	},
	props: {
		title: {
			type: String,
			required: true
		}
	},
	setup( props ) {
		const status = ref( 'loading' ); // loading | ready | error
		const data = ref( {
			articleTopics: [],
			categories: [],
			allCategories: []
		} );
		const showAll = ref( false );

		/**
		 * Format topic path for display.
		 * Converts "Culture.Media.Music" to "Music"
		 */
		const formatTopic = ( topic ) => {
			const parts = topic.split( '.' );
			// Return last part, removing asterisk
			return parts[ parts.length - 1 ].replace( '*', '' );
		};

		/**
		 * Get internal category route path.
		 */
		const categoryUrl = ( title ) => {
			return `/category/${ encodeURIComponent( title.replace( / /g, '_' ) ) }`;
		};

		/**
		 * Get Wikidata entity URL.
		 */
		const wikidataUrl = ( entityId ) => {
			return `https://www.wikidata.org/wiki/${ entityId }`;
		};

		/**
		 * Top categories to show (respects showAll toggle).
		 */
		const topCategories = computed( () => {
			const limit = showAll.value ? data.value.categories.length : 5;
			return data.value.categories.slice( 0, limit );
		} );

		/**
		 * Categories that have resolved P301 main topic concepts.
		 * Deduplicated by mainTopicId.
		 */
		const conceptCategories = computed( () => {
			const seen = new Set();
			return data.value.categories
				.filter( ( c ) => {
					if ( !c.mainTopicId || seen.has( c.mainTopicId ) ) {
						return false;
					}
					seen.add( c.mainTopicId );
					return true;
				} )
				.slice( 0, 8 );
		} );

		/**
		 * Fetch exploration data when title changes.
		 */
		const fetchData = async () => {
			if ( !props.title ) {
				return;
			}

			status.value = 'loading';
			showAll.value = false;

			try {
				data.value = await getExplorationData( props.title );
				status.value = 'ready';
			} catch ( e ) {
				console.error( 'Failed to fetch exploration data:', e );
				status.value = 'error';
			}
		};

		watch( () => props.title, fetchData, { immediate: true } );

		return {
			status,
			data,
			showAll,
			topCategories,
			conceptCategories,
			formatTopic,
			categoryUrl,
			wikidataUrl
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.exploration-panel {
	background: @background-color-neutral-subtle;
	border-radius: @border-radius-base;
	padding: @spacing-100;

	&__loading {
		display: flex;
		align-items: center;
		gap: @spacing-75;
		color: @color-subtle;
		font-size: @font-size-small;

		:deep( .cdx-progress-bar ) {
			width: 100px;
		}
	}

	&__error {
		font-size: @font-size-small;
	}

	&__section {
		&:not(:last-child) {
			margin-bottom: @spacing-100;
			padding-bottom: @spacing-100;
			border-bottom: @border-subtle;
		}
	}

	&__section-title {
		font-size: @font-size-small;
		font-weight: @font-weight-bold;
		color: @color-subtle;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		margin: 0 0 @spacing-75;
	}

	&__topics {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-50;
	}

	&__topic-chip {
		display: inline-block;
		padding: @spacing-25 @spacing-75;
		background: @background-color-progressive-subtle;
		color: @color-progressive;
		border-radius: @border-radius-pill;
		font-size: @font-size-small;
		font-weight: @font-weight-semi-bold;
	}

	&__categories {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	&__category {
		padding: @spacing-50 0;

		&:not(:last-child) {
			border-bottom: @border-width-base @border-style-base @border-color-subtle;
		}
	}

	&__category-link {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		text-decoration: none;
		color: @color-progressive;

		&:hover {
			text-decoration: underline;
		}
	}

	&__category-title {
		font-weight: @font-weight-semi-bold;
	}

	&__category-meta {
		font-size: @font-size-small;
		color: @color-subtle;
		white-space: nowrap;
		margin-left: @spacing-50;
	}

	&__category-tags {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-25;
		margin-top: @spacing-25;
	}

	&__tag {
		display: inline-block;
		padding: @spacing-12 @spacing-50;
		background: @background-color-neutral;
		color: @color-subtle;
		border-radius: @border-radius-base;
		font-size: @font-size-x-small;
	}

	&__concepts {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-50;
	}

	&__concept-link {
		display: inline-block;
		padding: @spacing-25 @spacing-75;
		background: @background-color-base;
		border: @border-subtle;
		border-radius: @border-radius-base;
		color: @color-base;
		text-decoration: none;
		font-size: @font-size-small;

		&:hover {
			background: @background-color-interactive-subtle;
			border-color: @border-color-interactive;
		}
	}

	&__toggle {
		margin-top: @spacing-75;
		text-align: center;
	}
}
</style>
