<template>
	<div class="category-view">
		<!-- Loading State -->
		<div v-if="status === 'loading'" class="category-view__loading">
			<CdxProgressBar />
			<p>Loading category...</p>
		</div>

		<!-- Error State -->
		<div v-else-if="status === 'error'" class="category-view__error">
			<CdxMessage type="error">
				{{ error }}
			</CdxMessage>
		</div>

		<!-- Content -->
		<template v-else-if="status === 'ready' && data">
			<!-- Breadcrumb Navigation -->
			<nav v-if="data.parentCategories?.length" class="category-view__breadcrumb">
				<span class="category-view__breadcrumb-label">In:</span>
				<RouterLink
					v-for="(parent, index) in data.parentCategories"
					:key="parent.title"
					:to="`/category/${encodeURIComponent(parent.title.replace(/ /g, '_'))}`"
					class="category-view__breadcrumb-link"
				>
					{{ parent.title }}
				</RouterLink>
			</nav>

			<!-- Hero Section -->
			<header
				class="category-view__hero"
				:class="{ 'category-view__hero--has-image': data.headerImage }"
				:style="heroStyle"
			>
				<div class="category-view__hero-overlay">
					<span class="category-view__label">Category</span>
					<h1 class="category-view__title">{{ categoryTitle }}</h1>
					<p v-if="data.metadata?.description" class="category-view__description">
						{{ data.metadata.description }}
					</p>
					<div class="category-view__stats">
						<span v-if="data.metadata?.pageCount" class="category-view__stat">
							{{ data.metadata.pageCount.toLocaleString() }} articles
						</span>
						<span v-if="data.metadata?.subcatCount" class="category-view__stat">
							{{ data.metadata.subcatCount }} subcategories
						</span>
					</div>
					<RouterLink
						:to="`/category/${encodeURIComponent(route.params.title)}/explore`"
						class="category-view__explore-btn"
					>
						Explore
					</RouterLink>
				</div>
			</header>

			<!-- Featured Articles (FA/GA badges) -->
			<section v-if="data.featuredArticles?.length" class="category-view__section category-view__section--featured">
				<h2 class="category-view__section-title">
					<span class="category-view__section-icon">★</span>
					Featured Articles
				</h2>
				<div class="category-view__featured-grid">
					<RouterLink
						v-for="member in data.featuredArticles"
						:key="member.pageid"
						:to="`/wiki/${encodeURIComponent(member.title.replace(/ /g, '_'))}`"
						class="category-view__featured-card"
					>
						<div v-if="member.thumbnail" class="category-view__featured-image">
							<img
								:src="member.thumbnail.url"
								:alt="member.title"
								loading="lazy"
							/>
						</div>
						<div class="category-view__featured-content">
							<div class="category-view__featured-badges">
								<span v-if="member.isFeatured" class="category-view__badge category-view__badge--featured">
									Featured
								</span>
								<span v-else-if="member.isGoodArticle" class="category-view__badge category-view__badge--good">
									Good Article
								</span>
							</div>
							<h3 class="category-view__featured-title">{{ member.title }}</h3>
							<p v-if="member.description" class="category-view__featured-description">
								{{ member.description }}
							</p>
							<p v-if="member.extract" class="category-view__featured-extract">
								{{ member.extract }}
							</p>
						</div>
					</RouterLink>
				</div>
			</section>

			<!-- Top/Notable Articles -->
			<section v-if="data.topArticles?.length" class="category-view__section">
				<h2 class="category-view__section-title">
					Notable Articles
					<span class="category-view__section-count">
						Most watched
					</span>
				</h2>
				<div class="category-view__top-grid">
					<RouterLink
						v-for="member in data.topArticles"
						:key="member.pageid"
						:to="`/wiki/${encodeURIComponent(member.title.replace(/ /g, '_'))}`"
						class="category-view__top-card"
					>
						<div class="category-view__top-image">
							<img
								:src="member.thumbnail.url"
								:alt="member.title"
								loading="lazy"
							/>
						</div>
						<div class="category-view__top-content">
							<h3 class="category-view__top-title">{{ member.title }}</h3>
							<p v-if="member.description" class="category-view__top-description">
								{{ member.description }}
							</p>
						</div>
					</RouterLink>
				</div>
			</section>

			<!-- Subcategories Navigation -->
			<section v-if="data.subcategories?.length" class="category-view__section">
				<h2 class="category-view__section-title">Explore Subcategories</h2>
				<div class="category-view__subcategories">
					<RouterLink
						v-for="subcat in data.subcategories"
						:key="subcat.pageid"
						:to="`/category/${encodeURIComponent(subcat.title.replace(/ /g, '_'))}`"
						class="category-view__subcat-link"
					>
						{{ subcat.title }}
					</RouterLink>
				</div>
			</section>

			<!-- Visual Grid of Remaining Members with Images -->
			<section v-if="data.membersWithImages?.length" class="category-view__section">
				<h2 class="category-view__section-title">
					More to Explore
					<span class="category-view__section-count">
						{{ totalItems }} articles
					</span>
				</h2>
				<div class="category-view__grid">
					<RouterLink
						v-for="member in paginatedMembers"
						:key="member.pageid"
						:to="`/wiki/${encodeURIComponent(member.title.replace(/ /g, '_'))}`"
						class="category-view__card"
					>
						<div class="category-view__card-image">
							<img
								:src="member.thumbnail.url"
								:alt="member.title"
								loading="lazy"
							/>
						</div>
						<div class="category-view__card-content">
							<h3 class="category-view__card-title">{{ member.title }}</h3>
							<p v-if="member.description" class="category-view__card-description">
								{{ member.description }}
							</p>
						</div>
					</RouterLink>
				</div>

				<!-- Pagination Controls -->
				<nav v-if="totalPages > 1" class="category-view__pagination">
					<CdxButton
						:disabled="currentPage <= 1"
						weight="quiet"
						@click="goToPage(currentPage - 1)"
					>
						Previous
					</CdxButton>
					<span class="category-view__pagination-info">
						Page {{ currentPage }} of {{ totalPages }}
					</span>
					<CdxButton
						:disabled="currentPage >= totalPages"
						weight="quiet"
						@click="goToPage(currentPage + 1)"
					>
						Next
					</CdxButton>
				</nav>
			</section>

			<!-- List of Members without Images -->
			<section v-if="data.membersWithoutImages?.length" class="category-view__section">
				<h2 class="category-view__section-title">
					More Articles
					<span class="category-view__section-count">
						{{ data.membersWithoutImages.length }} more
					</span>
				</h2>
				<ul class="category-view__list">
					<li
						v-for="member in data.membersWithoutImages"
						:key="member.pageid"
						class="category-view__list-item"
					>
						<RouterLink
							:to="`/wiki/${encodeURIComponent(member.title.replace(/ /g, '_'))}`"
							class="category-view__list-link"
						>
							<span class="category-view__list-title">{{ member.title }}</span>
							<span v-if="member.description" class="category-view__list-description">
								{{ member.description }}
							</span>
						</RouterLink>
					</li>
				</ul>
			</section>

			<!-- Link to Wikipedia -->
			<footer class="category-view__footer">
				<a
					:href="wikipediaCategoryUrl"
					target="_blank"
					rel="noopener"
					class="category-view__wiki-link"
				>
					View full category on Wikipedia
				</a>
			</footer>
		</template>
	</div>
</template>

<script>
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import { CdxProgressBar, CdxMessage, CdxButton } from '@wikimedia/codex';
import { getCategoryPageData } from '@/services/categories';
import { WIKI_LANG } from '@/config';

const ITEMS_PER_PAGE = 50;

export default {
	name: 'CategoryView',
	components: {
		RouterLink,
		CdxProgressBar,
		CdxMessage,
		CdxButton
	},
	setup() {
		const route = useRoute();
		const router = useRouter();

		const status = ref( 'loading' ); // loading | ready | error
		const error = ref( '' );
		const data = ref( null );

		const categoryTitle = computed( () => {
			const title = route.params.title || '';
			return decodeURIComponent( title ).replace( /_/g, ' ' );
		} );

		const heroStyle = computed( () => {
			if ( data.value?.headerImage?.url ) {
				return {
					backgroundImage: `url(${ data.value.headerImage.url })`
				};
			}
			return {};
		} );

		const wikipediaCategoryUrl = computed( () => {
			return `https://${ WIKI_LANG }.wikipedia.org/wiki/Category:${ encodeURIComponent( categoryTitle.value ) }`;
		} );

		// Pagination
		const currentPage = computed( () => {
			const page = parseInt( route.query.page, 10 );
			return isNaN( page ) || page < 1 ? 1 : page;
		} );

		const totalItems = computed( () => {
			return data.value?.membersWithImages?.length || 0;
		} );

		const totalPages = computed( () => {
			return Math.ceil( totalItems.value / ITEMS_PER_PAGE );
		} );

		const paginatedMembers = computed( () => {
			if ( !data.value?.membersWithImages ) {
				return [];
			}
			// Sort alphabetically by title
			const sorted = [ ...data.value.membersWithImages ].sort( ( a, b ) =>
				a.title.localeCompare( b.title )
			);
			const start = ( currentPage.value - 1 ) * ITEMS_PER_PAGE;
			return sorted.slice( start, start + ITEMS_PER_PAGE );
		} );

		const goToPage = ( page ) => {
			if ( page < 1 || page > totalPages.value ) {
				return;
			}
			router.push( {
				query: { ...route.query, page: page > 1 ? page : undefined }
			} );
		};

		const fetchData = async () => {
			const title = route.params.title;
			if ( !title ) {
				return;
			}

			status.value = 'loading';
			error.value = '';

			// Reset to page 1 when category changes
			if ( route.query.page ) {
				router.replace( { query: { ...route.query, page: undefined } } );
			}

			try {
				const decodedTitle = decodeURIComponent( title ).replace( /_/g, ' ' );
				data.value = await getCategoryPageData( decodedTitle );
				status.value = 'ready';
			} catch ( e ) {
				console.error( 'Failed to fetch category data:', e );
				error.value = e.message || 'Failed to load category';
				status.value = 'error';
			}
		};

		watch( () => route.params.title, fetchData, { immediate: true } );

		return {
			route,
			status,
			error,
			data,
			categoryTitle,
			heroStyle,
			wikipediaCategoryUrl,
			// Pagination
			currentPage,
			totalPages,
			totalItems,
			paginatedMembers,
			goToPage,
			ITEMS_PER_PAGE
		};
	}
};
</script>

<style scoped lang="less">
@import '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.category-view {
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
		max-width: 800px;
		margin: @spacing-200 auto;
		padding: @spacing-100;
	}

	// Breadcrumb Navigation
	&__breadcrumb {
		max-width: 1200px;
		margin: 0 auto;
		padding: @spacing-100;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: @spacing-50;
		font-size: @font-size-small;
	}

	&__breadcrumb-label {
		color: @color-subtle;
	}

	&__breadcrumb-link {
		color: @color-progressive;
		text-decoration: none;
		padding: @spacing-25 @spacing-75;
		background: @background-color-neutral-subtle;
		border-radius: @border-radius-base;
		transition: background-color 0.15s;

		&:hover {
			background: @background-color-progressive-subtle;
			text-decoration: none;
		}
	}

	// Hero Section
	&__hero {
		position: relative;
		padding: @spacing-200 @spacing-150;
		background: @background-color-neutral;
		background-size: cover;
		background-position: center;
		min-height: 200px;
		display: flex;
		align-items: flex-end;

		&--has-image {
			min-height: 350px;

			// Full-width gradient overlay
			&::after {
				content: '';
				position: absolute;
				inset: 0;
				background: linear-gradient(
					to top,
					rgba( 0, 0, 0, 0.85 ) 0%,
					rgba( 0, 0, 0, 0.6 ) 60%,
					transparent 100%
				);
			}
		}
	}

	&__hero-overlay {
		position: relative;
		z-index: 1;
		max-width: 1200px;
		width: 100%;
		margin: 0 auto;

		.category-view__hero--has-image & {
			color: @color-inverted-fixed;
		}
	}

	&__label {
		display: inline-block;
		padding: @spacing-25 @spacing-75;
		background: @background-color-progressive-subtle;
		color: @color-progressive;
		font-size: @font-size-small;
		font-weight: @font-weight-semi-bold;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		border-radius: @border-radius-base;
		margin-bottom: @spacing-75;

		.category-view__hero--has-image & {
			background: rgba( 255, 255, 255, 0.2 );
			color: @color-inverted-fixed;
		}
	}

	&__title {
		font-size: 2.5rem;
		font-family: @font-family-serif;
		font-weight: @font-weight-normal;
		line-height: @line-height-xxx-small;
		margin: 0 0 @spacing-75;

		.category-view__hero--has-image & {
			color: @color-inverted-fixed;
		}
	}

	&__description {
		font-size: @font-size-large;
		margin: 0 0 @spacing-75;
		opacity: 0.9;

		.category-view__hero--has-image & {
			color: @color-inverted-fixed;
		}
	}

	&__stats {
		display: flex;
		gap: @spacing-100;
		font-size: @font-size-medium;
		opacity: 0.8;

		.category-view__hero--has-image & {
			color: @color-inverted-fixed;
		}
	}

	&__stat {
		&::after {
			content: '·';
			margin-left: @spacing-100;
		}

		&:last-child::after {
			content: none;
		}
	}

	&__explore-btn {
		display: inline-block;
		margin-top: @spacing-100;
		padding: @spacing-50 @spacing-150;
		background: rgba( 255, 255, 255, 0.2 );
		backdrop-filter: blur( 8px );
		border-radius: @border-radius-pill;
		color: @color-inverted-fixed;
		text-decoration: none;
		font-weight: @font-weight-semi-bold;
		font-size: @font-size-medium;
		transition: background-color 0.15s, transform 0.15s;

		&:hover {
			background: rgba( 255, 255, 255, 0.3 );
			transform: translateY( -2px );
		}

		.category-view__hero:not( .category-view__hero--has-image ) & {
			background: @background-color-progressive-subtle;
			color: @color-progressive;

			&:hover {
				background: @background-color-progressive;
				color: @color-inverted-fixed;
			}
		}
	}

	// Sections
	&__section {
		max-width: 1200px;
		margin: 0 auto;
		padding: @spacing-150 @spacing-100;

		&:not( :last-child ) {
			border-bottom: @border-subtle;
		}
	}

	&__section-title {
		font-size: @font-size-x-large;
		font-weight: @font-weight-semi-bold;
		margin: 0 0 @spacing-100;
		display: flex;
		align-items: baseline;
		gap: @spacing-75;
	}

	&__section-count {
		font-size: @font-size-small;
		font-weight: @font-weight-normal;
		color: @color-subtle;
	}

	&__section-icon {
		color: #fc3;
	}

	&__section--featured {
		background: linear-gradient(
			135deg,
			rgba( 255, 204, 51, 0.08 ) 0%,
			transparent 50%
		);
	}

	// Featured Articles Grid
	&__featured-grid {
		display: grid;
		grid-template-columns: repeat( auto-fill, minmax( 350px, 1fr ) );
		gap: @spacing-100;
	}

	&__featured-card {
		display: flex;
		background: @background-color-base;
		border: @border-subtle;
		border-radius: @border-radius-base;
		overflow: hidden;
		text-decoration: none;
		color: inherit;
		transition: box-shadow 0.15s, transform 0.15s;

		&:hover {
			box-shadow: @box-shadow-drop-medium;
			transform: translateY( -2px );
		}

		@media ( max-width: @max-width-breakpoint-mobile ) {
			flex-direction: column;
		}
	}

	&__featured-image {
		flex: 0 0 200px;
		overflow: hidden;
		background: @background-color-neutral-subtle;

		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}

		@media ( max-width: @max-width-breakpoint-mobile ) {
			flex: none;
			height: 180px;
		}
	}

	&__featured-content {
		flex: 1;
		padding: @spacing-100;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	&__featured-badges {
		margin-bottom: @spacing-50;
	}

	&__badge {
		display: inline-block;
		padding: @spacing-25 @spacing-50;
		font-size: @font-size-x-small;
		font-weight: @font-weight-bold;
		text-transform: uppercase;
		letter-spacing: 0.5px;
		border-radius: @border-radius-base;

		&--featured {
			background: linear-gradient( 135deg, #fc3 0%, #f90 100% );
			color: @color-base-fixed;
		}

		&--good {
			background: @background-color-progressive-subtle;
			color: @color-progressive;
		}
	}

	&__featured-title {
		font-size: @font-size-large;
		font-weight: @font-weight-semi-bold;
		margin: 0 0 @spacing-50;
		color: @color-progressive;
	}

	&__featured-description {
		font-size: @font-size-small;
		color: @color-subtle;
		margin: 0 0 @spacing-50;
	}

	&__featured-extract {
		font-size: @font-size-small;
		color: @color-base;
		margin: 0;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		line-height: @line-height-medium;
	}

	// Top/Notable Articles Grid
	&__top-grid {
		display: grid;
		grid-template-columns: repeat( auto-fill, minmax( 300px, 1fr ) );
		gap: @spacing-100;
	}

	&__top-card {
		display: flex;
		align-items: center;
		gap: @spacing-100;
		background: @background-color-base;
		border: @border-subtle;
		border-radius: @border-radius-base;
		padding: @spacing-75;
		text-decoration: none;
		color: inherit;
		transition: box-shadow 0.15s, background-color 0.15s;

		&:hover {
			box-shadow: @box-shadow-drop-small;
			background: @background-color-neutral-subtle;
		}
	}

	&__top-image {
		flex: 0 0 80px;
		height: 80px;
		border-radius: @border-radius-base;
		overflow: hidden;
		background: @background-color-neutral-subtle;

		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}
	}

	&__top-content {
		flex: 1;
		min-width: 0;
	}

	&__top-title {
		font-size: @font-size-medium;
		font-weight: @font-weight-semi-bold;
		margin: 0 0 @spacing-25;
		color: @color-progressive;
	}

	&__top-description {
		font-size: @font-size-small;
		color: @color-subtle;
		margin: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	// Subcategories
	&__subcategories {
		display: flex;
		flex-wrap: wrap;
		gap: @spacing-50;
	}

	&__subcat-link {
		display: inline-block;
		padding: @spacing-50 @spacing-100;
		background: @background-color-neutral-subtle;
		border-radius: @border-radius-base;
		color: @color-progressive;
		text-decoration: none;
		font-size: @font-size-medium;
		transition: background-color 0.15s;

		&:hover {
			background: @background-color-progressive-subtle;
			text-decoration: none;
		}
	}

	// Visual Grid
	&__grid {
		display: grid;
		grid-template-columns: repeat( auto-fill, minmax( 280px, 1fr ) );
		gap: @spacing-100;
	}

	&__card {
		display: flex;
		flex-direction: column;
		background: @background-color-base;
		border: @border-subtle;
		border-radius: @border-radius-base;
		overflow: hidden;
		text-decoration: none;
		color: inherit;
		transition: box-shadow 0.15s, transform 0.15s;

		&:hover {
			box-shadow: @box-shadow-drop-medium;
			transform: translateY( -2px );
		}
	}

	&__card-image {
		aspect-ratio: 4 / 3;
		overflow: hidden;
		background: @background-color-neutral-subtle;

		img {
			width: 100%;
			height: 100%;
			object-fit: cover;
		}
	}

	&__card-content {
		padding: @spacing-100;
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	&__card-title {
		font-size: @font-size-medium;
		font-weight: @font-weight-semi-bold;
		margin: 0 0 @spacing-50;
		color: @color-progressive;
	}

	&__card-description {
		font-size: @font-size-small;
		color: @color-subtle;
		margin: 0;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	// Pagination
	&__pagination {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: @spacing-100;
		margin-top: @spacing-150;
		padding-top: @spacing-100;
		border-top: @border-subtle;
	}

	&__pagination-info {
		font-size: @font-size-small;
		color: @color-subtle;
	}

	// List View
	&__list {
		list-style: none;
		margin: 0;
		padding: 0;
		column-count: 2;
		column-gap: @spacing-150;

		@media ( max-width: @max-width-breakpoint-tablet ) {
			column-count: 1;
		}
	}

	&__list-item {
		break-inside: avoid;
		margin-bottom: @spacing-50;
	}

	&__list-link {
		display: block;
		padding: @spacing-75;
		border-radius: @border-radius-base;
		text-decoration: none;
		transition: background-color 0.15s;

		&:hover {
			background: @background-color-neutral-subtle;
		}
	}

	&__list-title {
		display: block;
		color: @color-progressive;
		font-weight: @font-weight-semi-bold;
	}

	&__list-description {
		display: block;
		font-size: @font-size-small;
		color: @color-subtle;
		margin-top: @spacing-25;
	}

	// Footer
	&__footer {
		max-width: 1200px;
		margin: 0 auto;
		padding: @spacing-150 @spacing-100;
		text-align: center;
	}

	&__wiki-link {
		color: @color-subtle;
		font-size: @font-size-small;

		&:hover {
			color: @color-progressive;
		}
	}
}

// Dark mode adjustments
.app--dark .category-view {
	&__hero:not( &__hero--has-image ) {
		background: @background-color-neutral;
	}

	&__card {
		background: @background-color-neutral-subtle;
		border-color: @border-color-muted;
	}
}
</style>
