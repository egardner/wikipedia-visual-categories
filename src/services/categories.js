/**
 * Category exploration service for fetching and ranking Wikipedia categories.
 * Combines Wikipedia categories, Wikidata relationships, and Lift Wing topic predictions.
 */

import { WIKI_LANG } from '@/config';

const USER_AGENT = 'VisualCategories/0.1 (Wikimedia Hackathon Prototype)';

/**
 * Fetch categories for an article from Wikipedia.
 * Filters out hidden (maintenance) categories.
 *
 * @param {string} title - Article title
 * @return {Promise<Array<{title: string, hidden: boolean}>>} Categories
 */
export async function getArticleCategories( title ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: title,
		prop: 'categories',
		clprop: 'hidden',
		cllimit: '100',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		throw new Error( `Failed to fetch categories: ${ response.status }` );
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );
	const page = pages[ 0 ];

	if ( !page || page.missing ) {
		return [];
	}

	return ( page.categories || [] ).map( ( cat ) => ( {
		title: cat.title.replace( 'Category:', '' ),
		hidden: 'hidden' in cat
	} ) );
}

/**
 * Get Wikidata entity ID for a Wikipedia category.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @return {Promise<string|null>} Wikidata entity ID or null
 */
export async function getCategoryWikidataId( categoryTitle ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: `Category:${ categoryTitle }`,
		prop: 'pageprops',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		return null;
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );
	const page = pages[ 0 ];

	return page?.pageprops?.wikibase_item || null;
}

/**
 * Get category member count (pages + subcategories).
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @return {Promise<number>} Member count
 */
export async function getCategoryMemberCount( categoryTitle ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: `Category:${ categoryTitle }`,
		prop: 'categoryinfo',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		return 0;
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );
	const page = pages[ 0 ];
	const info = page?.categoryinfo || {};

	return ( info.pages || 0 ) + ( info.subcats || 0 );
}

/**
 * Batch fetch Wikidata properties for multiple category entities.
 * Gets P301 (main topic) and P971 (combines topics) for each.
 *
 * @param {Array<string>} entityIds - Wikidata entity IDs
 * @return {Promise<Map<string, {mainTopic: string|null, combinesTopics: string[], mainTopicId: string|null}>>}
 */
export async function batchGetCategoryWikidataInfo( entityIds ) {
	if ( entityIds.length === 0 ) {
		return new Map();
	}

	// Build SPARQL query for P301 and P971
	const values = entityIds.map( ( id ) => `wd:${ id }` ).join( ' ' );
	const query = `
		SELECT ?cat ?mainTopic ?mainTopicLabel ?combinesLabel WHERE {
			VALUES ?cat { ${ values } }
			OPTIONAL { ?cat wdt:P301 ?mainTopic . }
			OPTIONAL { ?cat wdt:P971 ?combines . }
			SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
		}
	`;

	const url = `https://query.wikidata.org/sparql?query=${ encodeURIComponent( query ) }`;
	const response = await fetch( url, {
		headers: {
			Accept: 'application/json',
			'User-Agent': USER_AGENT
		}
	} );

	if ( !response.ok ) {
		console.error( 'SPARQL query failed:', response.status );
		return new Map();
	}

	const data = await response.json();
	const results = new Map();

	// Initialize all entities
	for ( const id of entityIds ) {
		results.set( id, { mainTopic: null, mainTopicId: null, combinesTopics: [] } );
	}

	// Process results
	for ( const row of data.results?.bindings || [] ) {
		const catUri = row.cat?.value || '';
		const catId = catUri.split( '/' ).pop();
		const entry = results.get( catId );

		if ( !entry ) {
			continue;
		}

		if ( row.mainTopicLabel?.value && !row.mainTopicLabel.value.startsWith( 'Q' ) ) {
			entry.mainTopic = row.mainTopicLabel.value;
			if ( row.mainTopic?.value ) {
				entry.mainTopicId = row.mainTopic.value.split( '/' ).pop();
			}
		}

		if ( row.combinesLabel?.value && !row.combinesLabel.value.startsWith( 'Q' ) ) {
			if ( !entry.combinesTopics.includes( row.combinesLabel.value ) ) {
				entry.combinesTopics.push( row.combinesLabel.value );
			}
		}
	}

	return results;
}

/**
 * Get concept richness (property count) for a Wikidata entity.
 *
 * @param {string} entityId - Wikidata entity ID
 * @return {Promise<number>} Property count
 */
export async function getConceptRichness( entityId ) {
	const query = `SELECT (COUNT(?p) as ?count) WHERE { wd:${ entityId } ?p ?o . }`;
	const url = `https://query.wikidata.org/sparql?query=${ encodeURIComponent( query ) }`;

	const response = await fetch( url, {
		headers: {
			Accept: 'application/json',
			'User-Agent': USER_AGENT
		}
	} );

	if ( !response.ok ) {
		return 0;
	}

	const data = await response.json();
	return parseInt( data.results?.bindings?.[ 0 ]?.count?.value || '0', 10 );
}

/**
 * Fetch article topic predictions from Lift Wing API.
 *
 * @param {string} title - Article title
 * @param {string} lang - Language code (default: WIKI_LANG)
 * @return {Promise<Array<{topic: string, score: number}>>} Topic predictions
 */
export async function getArticleTopics( title, lang = WIKI_LANG ) {
	const url = 'https://api.wikimedia.org/service/lw/inference/v1/models/outlink-topic-model:predict';

	const response = await fetch( url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'Api-User-Agent': USER_AGENT
		},
		body: JSON.stringify( {
			page_title: title.replace( / /g, '_' ),
			lang
		} )
	} );

	if ( !response.ok ) {
		console.error( 'ArticleTopic API failed:', response.status );
		return [];
	}

	const data = await response.json();
	return data.prediction?.results || [];
}

/**
 * Check if combined topics suggest low exploration value.
 * Topics like year, birth, death, or generic location are less useful.
 *
 * @param {string[]} topics - Combined topic labels
 * @return {boolean} True if topics suggest low exploration value
 */
function hasLowValueCombinedTopics( topics ) {
	const lowValuePatterns = [
		/^\d{4}$/, // Years like "1989"
		/^year of birth$/i,
		/^year of death$/i,
		/^place of birth$/i,
		/^date of birth$/i,
		/^date of death$/i,
		/^living$/i,
		/^human$/i,
		/^life$/i
	];

	// If most topics match low-value patterns, return true
	const lowValueCount = topics.filter( ( t ) =>
		lowValuePatterns.some( ( p ) => p.test( t ) )
	).length;

	return lowValueCount >= topics.length / 2;
}

/**
 * Score a category for exploration usefulness.
 *
 * @param {Object} category - Category data
 * @param {string} category.title - Category title
 * @param {boolean} category.hidden - Whether category is hidden
 * @param {number} category.memberCount - Number of members
 * @param {string|null} category.mainTopic - P301 main topic label
 * @param {string|null} category.mainTopicId - P301 main topic Wikidata ID
 * @param {string[]} category.combinesTopics - P971 combined topic labels
 * @param {number} category.conceptRichness - Property count of main topic entity
 * @return {number} Score (higher = more useful for exploration)
 */
export function scoreCategory( category ) {
	// Filter out hidden categories entirely
	if ( category.hidden ) {
		return 0;
	}

	// Filter out categories that are too broad or too narrow
	if ( category.memberCount > 5000 ) {
		return 0;
	}
	if ( category.memberCount < 5 && category.memberCount > 0 ) {
		return 0;
	}

	// Filter by title patterns
	const title = category.title;
	if ( /^\d{4} births$/.test( title ) ) {
		return 0;
	}
	if ( /^\d{4} deaths$/.test( title ) ) {
		return 0;
	}
	if ( /^Living people$/i.test( title ) ) {
		return 0;
	}
	if ( /^[A-Z][a-z]+ stubs$/.test( title ) ) {
		return 0;
	}

	let score = 1; // Base score

	// Bonus for having P301 main topic
	if ( category.mainTopic ) {
		score += 3;
	}

	// Bonus for having meaningful P971 combined topics
	if ( category.combinesTopics.length > 0 ) {
		if ( !hasLowValueCombinedTopics( category.combinesTopics ) ) {
			score += 2;
		}
	}

	// Bonus for concept richness (log scale)
	if ( category.conceptRichness > 0 ) {
		score += Math.log10( category.conceptRichness ) / 2;
	}

	// Sweet spot bonus for member count
	if ( category.memberCount >= 20 && category.memberCount <= 500 ) {
		score += 1;
	}

	// Penalty for ancestry/descent categories (low exploration value)
	if ( /people of .* descent$/i.test( title ) ) {
		score -= 1;
	}

	// Penalty for "people from" geographic categories (often too specific)
	if ( /^People from /i.test( title ) ) {
		score -= 0.5;
	}

	return Math.max( 0, score );
}

/**
 * Fetch and rank categories for an article.
 * Combines Wikipedia categories with Wikidata metadata.
 *
 * @param {string} title - Article title
 * @return {Promise<Array<Object>>} Ranked categories with metadata
 */
export async function getRankedCategories( title ) {
	// Fetch base categories
	const categories = await getArticleCategories( title );

	// Filter visible categories
	const visibleCategories = categories.filter( ( c ) => !c.hidden );

	if ( visibleCategories.length === 0 ) {
		return [];
	}

	// Batch fetch Wikidata IDs
	const wikidataIds = await Promise.all(
		visibleCategories.map( ( c ) => getCategoryWikidataId( c.title ) )
	);

	// Map categories to their Wikidata IDs
	const categoriesWithIds = visibleCategories.map( ( cat, i ) => ( {
		...cat,
		wikidataId: wikidataIds[ i ]
	} ) );

	// Get unique non-null Wikidata IDs
	const uniqueIds = [ ...new Set( wikidataIds.filter( Boolean ) ) ];

	// Batch fetch Wikidata info
	const wikidataInfo = await batchGetCategoryWikidataInfo( uniqueIds );

	// Batch fetch member counts (in parallel, limited concurrency)
	const memberCounts = await Promise.all(
		visibleCategories.map( ( c ) => getCategoryMemberCount( c.title ) )
	);

	// Combine all data
	const enrichedCategories = categoriesWithIds.map( ( cat, i ) => {
		const wdInfo = cat.wikidataId ? wikidataInfo.get( cat.wikidataId ) : null;
		return {
			...cat,
			memberCount: memberCounts[ i ],
			mainTopic: wdInfo?.mainTopic || null,
			mainTopicId: wdInfo?.mainTopicId || null,
			combinesTopics: wdInfo?.combinesTopics || [],
			conceptRichness: 0 // Will be populated for top candidates
		};
	} );

	// Score all categories
	const scoredCategories = enrichedCategories.map( ( cat ) => ( {
		...cat,
		score: scoreCategory( cat )
	} ) );

	// Sort by score descending
	scoredCategories.sort( ( a, b ) => b.score - a.score );

	// For top 10 categories with mainTopicId, fetch concept richness
	const topWithMainTopic = scoredCategories
		.filter( ( c ) => c.mainTopicId && c.score > 0 )
		.slice( 0, 10 );

	if ( topWithMainTopic.length > 0 ) {
		const richness = await Promise.all(
			topWithMainTopic.map( ( c ) => getConceptRichness( c.mainTopicId ) )
		);

		// Update richness and re-score
		topWithMainTopic.forEach( ( cat, i ) => {
			cat.conceptRichness = richness[ i ];
			cat.score = scoreCategory( cat );
		} );

		// Re-sort after updating scores
		scoredCategories.sort( ( a, b ) => b.score - a.score );
	}

	return scoredCategories;
}

/**
 * Get full exploration data for an article.
 * Combines ArticleTopic predictions with ranked categories.
 *
 * @param {string} title - Article title
 * @return {Promise<Object>} Exploration data
 */
export async function getExplorationData( title ) {
	// Fetch both in parallel
	const [ topics, rankedCategories ] = await Promise.all( [
		getArticleTopics( title ),
		getRankedCategories( title )
	] );

	// Filter topics above threshold
	const relevantTopics = topics.filter( ( t ) => t.score >= 0.5 );

	// Get top categories (score > 0)
	const topCategories = rankedCategories
		.filter( ( c ) => c.score > 0 )
		.slice( 0, 15 );

	return {
		title,
		articleTopics: relevantTopics,
		categories: topCategories,
		allCategories: rankedCategories
	};
}

// =============================================================================
// Category Page Data Functions
// =============================================================================

/**
 * Get the main topic image for a category via Wikidata P301 -> P18.
 * Returns a large image suitable for hero/background use.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @return {Promise<{url: string, width: number, height: number}|null>} Image data or null
 */
export async function getCategoryHeaderImage( categoryTitle ) {
	// First get the category's Wikidata ID
	const categoryWdId = await getCategoryWikidataId( categoryTitle );
	if ( !categoryWdId ) {
		return null;
	}

	// Query for P301 (main topic) and its P18 (image)
	const query = `
		SELECT ?image WHERE {
			wd:${ categoryWdId } wdt:P301 ?mainTopic .
			?mainTopic wdt:P18 ?image .
		}
		LIMIT 1
	`;

	const url = `https://query.wikidata.org/sparql?query=${ encodeURIComponent( query ) }`;
	const response = await fetch( url, {
		headers: {
			Accept: 'application/json',
			'User-Agent': USER_AGENT
		}
	} );

	if ( !response.ok ) {
		return null;
	}

	const data = await response.json();
	const imageUrl = data.results?.bindings?.[ 0 ]?.image?.value;

	if ( !imageUrl ) {
		return null;
	}

	// Get direct thumbnail URL via Commons API (1200px wide for hero images)
	const thumbUrl = await getCommonsThumbUrl( imageUrl, 1200 );

	if ( !thumbUrl ) {
		return null;
	}

	return {
		url: thumbUrl,
		original: imageUrl
	};
}

/**
 * Convert a Wikimedia Commons file URL to a direct thumbnail URL.
 * Uses the MediaWiki API to get the actual thumbnail URL to avoid redirect issues.
 *
 * @param {string} commonsUrl - Original Commons file URL (Special:FilePath format)
 * @param {number} width - Desired thumbnail width
 * @return {Promise<string|null>} Direct thumbnail URL or null
 */
async function getCommonsThumbUrl( commonsUrl, width ) {
	// Extract filename from Commons URL
	// URLs look like: http://commons.wikimedia.org/wiki/Special:FilePath/Example.jpg
	const filename = decodeURIComponent( commonsUrl.split( '/' ).pop() );
	if ( !filename ) {
		return null;
	}

	// Use Commons API to get the actual thumbnail URL
	const params = new URLSearchParams( {
		action: 'query',
		titles: `File:${ filename }`,
		prop: 'imageinfo',
		iiprop: 'url',
		iiurlwidth: width.toString(),
		format: 'json',
		origin: '*'
	} );

	const url = `https://commons.wikimedia.org/w/api.php?${ params }`;

	try {
		const response = await fetch( url, {
			headers: { 'Api-User-Agent': USER_AGENT }
		} );

		if ( !response.ok ) {
			return null;
		}

		const data = await response.json();
		const pages = Object.values( data.query?.pages || {} );
		const imageInfo = pages[ 0 ]?.imageinfo?.[ 0 ];

		// Return the thumbnail URL if available, otherwise the original
		return imageInfo?.thumburl || imageInfo?.url || null;
	} catch ( error ) {
		console.error( 'Failed to get Commons thumbnail URL:', error );
		return null;
	}
}

/**
 * Get category metadata including description and counts.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @return {Promise<Object>} Category metadata
 */
export async function getCategoryMetadata( categoryTitle ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: `Category:${ categoryTitle }`,
		prop: 'categoryinfo|pageprops|description',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		throw new Error( `Failed to fetch category metadata: ${ response.status }` );
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );
	const page = pages[ 0 ];

	if ( !page || page.missing ) {
		return null;
	}

	const info = page.categoryinfo || {};

	return {
		title: categoryTitle,
		description: page.description || null,
		wikidataId: page.pageprops?.wikibase_item || null,
		pageCount: info.pages || 0,
		subcatCount: info.subcats || 0,
		fileCount: info.files || 0
	};
}

/**
 * Quality badge Wikidata IDs
 */
const BADGE_FEATURED_ARTICLE = 'Q17437796';
const BADGE_GOOD_ARTICLE = 'Q17437798';

/**
 * Get category members (articles) with images, descriptions, and quality signals.
 * Includes watchers count, article length, and quality badges for importance ranking.
 * Handles non-free images (like album covers) that pageimages API doesn't return directly.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @param {number} limit - Maximum number of members to fetch
 * @return {Promise<Array<Object>>} Category members with metadata and quality signals
 */
export async function getCategoryMembers( categoryTitle, limit = 50 ) {
	const params = new URLSearchParams( {
		action: 'query',
		generator: 'categorymembers',
		gcmtitle: `Category:${ categoryTitle }`,
		gcmtype: 'page',
		gcmlimit: limit.toString(),
		redirects: '1', // Resolve redirects to get target page metadata
		prop: 'pageimages|description|extracts|info|pageprops',
		piprop: 'thumbnail',
		pithumbsize: '400', // Larger thumbnails for visual impact
		exintro: '1',
		exlimit: limit.toString(),
		explaintext: '1',
		exchars: '200', // Limit extract length
		inprop: 'watchers',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		throw new Error( `Failed to fetch category members: ${ response.status }` );
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );

	// Build redirect map: target title -> original title
	// So we can display the original category member title
	const redirectMap = new Map();
	for ( const redirect of data.query?.redirects || [] ) {
		redirectMap.set( redirect.to, redirect.from );
	}

	// Map to consistent structure with quality signals
	// Track pages that have page_image but no thumbnail (non-free images)
	const members = [];
	const missingThumbnails = []; // { index, filename }

	for ( const page of pages ) {
		const props = page.pageprops || {};
		const isFeatured = `wikibase-badge-${ BADGE_FEATURED_ARTICLE }` in props;
		const isGoodArticle = `wikibase-badge-${ BADGE_GOOD_ARTICLE }` in props;

		// Use original title if this was a redirect, otherwise use page title
		const originalTitle = redirectMap.get( page.title ) || page.title;

		const member = {
			pageid: page.pageid,
			title: originalTitle,
			description: page.description || null,
			extract: page.extract || null,
			thumbnail: page.thumbnail ? {
				url: page.thumbnail.source,
				width: page.thumbnail.width,
				height: page.thumbnail.height
			} : null,
			// Quality signals
			watchers: page.watchers || 0,
			length: page.length || 0,
			isFeatured,
			isGoodArticle,
			wikidataId: props.wikibase_item || null
		};

		// Check for images not returned by pageimages API
		// page_image = non-free (fair use) images, page_image_free = freely licensed images
		const fallbackImage = props.page_image || props.page_image_free;
		if ( !member.thumbnail && fallbackImage ) {
			missingThumbnails.push( {
				index: members.length,
				filename: fallbackImage
			} );
		}

		members.push( member );
	}

	// Fetch thumbnails for non-free images in batch
	if ( missingThumbnails.length > 0 ) {
		const thumbnailMap = await batchGetImageThumbnails(
			missingThumbnails.map( ( m ) => m.filename ),
			400
		);

		// Apply fetched thumbnails to members
		for ( const { index, filename } of missingThumbnails ) {
			const thumbUrl = thumbnailMap.get( filename );
			if ( thumbUrl ) {
				members[ index ].thumbnail = {
					url: thumbUrl,
					width: 400,
					height: 400 // Approximate, actual may vary
				};
			}
		}
	}

	// Score each member for importance
	const scoredMembers = members.map( ( member ) => ( {
		...member,
		importanceScore: calculateImportanceScore( member )
	} ) );

	// Sort by importance score (highest first)
	scoredMembers.sort( ( a, b ) => b.importanceScore - a.importanceScore );

	return scoredMembers;
}

/**
 * Batch fetch thumbnail URLs for image files.
 * Used to get thumbnails for non-free images that pageimages doesn't return.
 * Handles chunking for API limits (max 50 titles per request).
 *
 * @param {string[]} filenames - Array of image filenames (without "File:" prefix)
 * @param {number} width - Desired thumbnail width
 * @return {Promise<Map<string, string>>} Map of filename to thumbnail URL
 */
async function batchGetImageThumbnails( filenames, width ) {
	if ( filenames.length === 0 ) {
		return new Map();
	}

	const result = new Map();
	const BATCH_SIZE = 50; // Wikipedia API limit for titles per request

	// Process in chunks of 50
	for ( let i = 0; i < filenames.length; i += BATCH_SIZE ) {
		const chunk = filenames.slice( i, i + BATCH_SIZE );
		const titles = chunk.map( ( f ) => `File:${ f }` ).join( '|' );

		const params = new URLSearchParams( {
			action: 'query',
			titles,
			prop: 'imageinfo',
			iiprop: 'url',
			iiurlwidth: width.toString(),
			format: 'json',
			origin: '*'
		} );

		const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;

		try {
			const response = await fetch( url, {
				headers: { 'Api-User-Agent': USER_AGENT }
			} );

			if ( !response.ok ) {
				continue;
			}

			const data = await response.json();
			const pages = Object.values( data.query?.pages || {} );

			for ( const page of pages ) {
				if ( page.imageinfo?.[ 0 ] ) {
					// Extract filename from title (remove "File:" prefix)
					// Normalize to use underscores (matching page_image format)
					const filename = page.title.replace( /^File:/, '' ).replace( / /g, '_' );
					const thumbUrl = page.imageinfo[ 0 ].thumburl || page.imageinfo[ 0 ].url;
					if ( thumbUrl ) {
						result.set( filename, thumbUrl );
					}
				}
			}
		} catch ( error ) {
			console.error( 'Failed to batch fetch image thumbnails:', error );
		}
	}

	return result;
}

/**
 * Calculate an importance score for a category member.
 * Higher score = more important/notable article.
 *
 * @param {Object} member - Category member with quality signals
 * @return {number} Importance score
 */
function calculateImportanceScore( member ) {
	let score = 0;

	// Featured article: highest quality signal (+100)
	if ( member.isFeatured ) {
		score += 100;
	}

	// Good article: high quality signal (+50)
	if ( member.isGoodArticle ) {
		score += 50;
	}

	// Has thumbnail: visual appeal (+10)
	if ( member.thumbnail ) {
		score += 10;
	}

	// Watchers: reader interest (log scale, max ~20 points)
	if ( member.watchers > 0 ) {
		score += Math.min( 20, Math.log10( member.watchers ) * 5 );
	}

	// Article length: comprehensiveness (log scale, max ~15 points)
	if ( member.length > 0 ) {
		score += Math.min( 15, Math.log10( member.length ) * 2 );
	}

	return score;
}

/**
 * Get parent categories for breadcrumb navigation.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @param {number} limit - Maximum number of parents to fetch
 * @return {Promise<Array<Object>>} Parent categories
 */
export async function getParentCategories( categoryTitle, limit = 10 ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: `Category:${ categoryTitle }`,
		prop: 'categories',
		cllimit: limit.toString(),
		clshow: '!hidden', // Exclude hidden/maintenance categories
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		return [];
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );
	const page = pages[ 0 ];

	if ( !page || page.missing ) {
		return [];
	}

	return ( page.categories || [] ).map( ( cat ) => ( {
		title: cat.title.replace( 'Category:', '' )
	} ) );
}

/**
 * Get subcategories for navigation.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @param {number} limit - Maximum number of subcategories to fetch
 * @return {Promise<Array<Object>>} Subcategories with metadata
 */
export async function getSubcategories( categoryTitle, limit = 200 ) {
	const params = new URLSearchParams( {
		action: 'query',
		list: 'categorymembers',
		cmtitle: `Category:${ categoryTitle }`,
		cmtype: 'subcat',
		cmlimit: limit.toString(),
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		throw new Error( `Failed to fetch subcategories: ${ response.status }` );
	}

	const data = await response.json();
	const members = data.query?.categorymembers || [];

	return members.map( ( cat ) => ( {
		pageid: cat.pageid,
		title: cat.title.replace( 'Category:', '' )
	} ) );
}

/**
 * Get full category page data for display.
 * Combines header image, metadata, members, and subcategories.
 * Separates featured/notable articles for prominent display.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @return {Promise<Object>} Complete category page data
 */
export async function getCategoryPageData( categoryTitle ) {
	// Fetch all data in parallel
	const [
		headerImage,
		metadata,
		members,
		subcategories,
		parentCategories
	] = await Promise.all( [
		getCategoryHeaderImage( categoryTitle ).catch( () => null ),
		getCategoryMetadata( categoryTitle ),
		getCategoryMembers( categoryTitle, 100 ),
		getSubcategories( categoryTitle, 200 ),
		getParentCategories( categoryTitle, 5 )
	] );

	// Get Wikidata info if we have the ID
	let wikidataInfo = null;
	if ( metadata?.wikidataId ) {
		const infoMap = await batchGetCategoryWikidataInfo( [ metadata.wikidataId ] );
		wikidataInfo = infoMap.get( metadata.wikidataId );
	}

	// Separate featured/good articles for prominent display
	const featuredArticles = members.filter( ( m ) => m.isFeatured || m.isGoodArticle );

	// Top articles: high importance score, have images, not in featured
	const featuredTitles = new Set( featuredArticles.map( ( m ) => m.title ) );
	const topArticles = members
		.filter( ( m ) =>
			m.thumbnail &&
			!featuredTitles.has( m.title ) &&
			m.importanceScore >= 25 // Threshold for "notable"
		)
		.slice( 0, 6 );

	// Remaining articles with images (excluding featured and top)
	const topTitles = new Set( topArticles.map( ( m ) => m.title ) );
	const remainingWithImages = members.filter( ( m ) =>
		m.thumbnail &&
		!featuredTitles.has( m.title ) &&
		!topTitles.has( m.title )
	);

	// Articles without images
	const withoutImages = members.filter( ( m ) => !m.thumbnail );

	return {
		title: categoryTitle,
		headerImage,
		metadata,
		wikidataInfo,
		members,
		// Segmented for display
		featuredArticles,
		topArticles,
		membersWithImages: remainingWithImages,
		membersWithoutImages: withoutImages,
		subcategories,
		parentCategories
	};
}
