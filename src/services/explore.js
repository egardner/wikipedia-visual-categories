/**
 * Explore mode service for surfacing interesting, unexpected content.
 * Combines Wikipedia morelike search, Commons media, and Wikidata relationships.
 */

import { WIKI_LANG } from '@/config';

const USER_AGENT = 'VisualCategories/0.1 (Wikimedia Hackathon Prototype)';

/**
 * Get similar articles using Wikipedia's morelike search.
 * Finds articles with similar word frequency and length to seed articles.
 *
 * @param {string|string[]} seedTitles - One or more article titles to find similar content for
 * @param {number} limit - Maximum results (default 20)
 * @return {Promise<Array>} Similar articles with metadata
 */
export async function getMoreLikeArticles( seedTitles, limit = 20 ) {
	const seeds = Array.isArray( seedTitles ) ? seedTitles : [ seedTitles ];
	const seedParam = seeds.map( ( t ) => t.replace( / /g, '_' ) ).join( '|' );

	const params = new URLSearchParams( {
		action: 'query',
		generator: 'search',
		gsrsearch: `morelike:${ seedParam }`,
		gsrlimit: limit.toString(),
		prop: 'pageimages|description|extracts|info|categories',
		piprop: 'thumbnail',
		pithumbsize: '600',
		exintro: '1',
		explaintext: '1',
		exchars: '250',
		inprop: 'watchers',
		cllimit: '10',
		clshow: '!hidden',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		console.error( 'Morelike search failed:', response.status );
		return [];
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );

	return pages.map( ( page ) => ( {
		pageid: page.pageid,
		title: page.title,
		description: page.description || null,
		extract: page.extract || null,
		thumbnail: page.thumbnail ? {
			url: page.thumbnail.source,
			width: page.thumbnail.width,
			height: page.thumbnail.height
		} : null,
		watchers: page.watchers || 0,
		length: page.length || 0,
		categories: ( page.categories || [] ).map( ( c ) => c.title.replace( 'Category:', '' ) )
	} ) );
}

/**
 * Get Commons category name for a Wikipedia category via Wikidata.
 * Checks both direct P373 property and P301 (main topic) → P373 path.
 *
 * @param {string} categoryWikidataId - Wikidata ID of the category (e.g., 'Q12345')
 * @return {Promise<string|null>} Commons category name or null
 */
export async function getCommonsCategoryForWikidata( categoryWikidataId ) {
	const query = `
		SELECT ?commonsCategory WHERE {
			{
				wd:${ categoryWikidataId } wdt:P373 ?commonsCategory .
			}
			UNION
			{
				wd:${ categoryWikidataId } wdt:P301 ?mainTopic .
				?mainTopic wdt:P373 ?commonsCategory .
			}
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
	return data.results?.bindings?.[ 0 ]?.commonsCategory?.value || null;
}

/**
 * Get media files from a Commons category.
 *
 * @param {string} categoryName - Commons category name (without "Category:" prefix)
 * @param {number} limit - Maximum files to fetch
 * @return {Promise<Array>} Media files with metadata
 */
export async function getCommonsMedia( categoryName, limit = 30 ) {
	const params = new URLSearchParams( {
		action: 'query',
		generator: 'categorymembers',
		gcmtitle: `Category:${ categoryName }`,
		gcmtype: 'file',
		gcmlimit: limit.toString(),
		prop: 'imageinfo',
		iiprop: 'url|extmetadata|size|mime',
		iiurlwidth: '800',
		format: 'json',
		origin: '*'
	} );

	const url = `https://commons.wikimedia.org/w/api.php?${ params }`;
	const response = await fetch( url, {
		headers: { 'Api-User-Agent': USER_AGENT }
	} );

	if ( !response.ok ) {
		return [];
	}

	const data = await response.json();
	const pages = Object.values( data.query?.pages || {} );

	return pages
		.filter( ( p ) => p.imageinfo?.[ 0 ] )
		.map( ( page ) => {
			const info = page.imageinfo[ 0 ];
			const meta = info.extmetadata || {};

			return {
				pageid: page.pageid,
				title: page.title.replace( 'File:', '' ),
				url: info.thumburl || info.url,
				originalUrl: info.url,
				width: info.thumbwidth || info.width,
				height: info.thumbheight || info.height,
				mime: info.mime,
				description: meta.ImageDescription?.value || null,
				artist: meta.Artist?.value || null,
				license: meta.LicenseShortName?.value || null
			};
		} )
		.filter( ( m ) => m.mime?.startsWith( 'image/' ) );
}

/**
 * Get related articles for a category using morelike search on top members.
 * Surfaces tangential connections that aren't direct category members.
 *
 * @param {Array} categoryMembers - Category members to use as seeds
 * @param {number} seedCount - Number of top members to use as seeds
 * @param {number} limit - Maximum related articles to return
 * @return {Promise<Array>} Related articles not in the source category
 */
export async function getRelatedArticles( categoryMembers, seedCount = 5, limit = 15 ) {
	// Select top members with images as seeds
	const seeds = categoryMembers
		.filter( ( m ) => m.thumbnail )
		.slice( 0, seedCount )
		.map( ( m ) => m.title );

	if ( seeds.length === 0 ) {
		return [];
	}

	const moreLike = await getMoreLikeArticles( seeds, limit * 2 );

	// Filter out articles that are already in the category
	const memberTitles = new Set( categoryMembers.map( ( m ) => m.title ) );
	const related = moreLike.filter( ( a ) => !memberTitles.has( a.title ) );

	// Score and sort by interestingness
	const scored = related.map( ( a ) => ( {
		...a,
		interestScore: calculateInterestingness( a )
	} ) );

	scored.sort( ( a, b ) => b.interestScore - a.interestScore );

	return scored.slice( 0, limit );
}

/**
 * Calculate "interestingness" score for content discovery.
 * Higher scores = more unexpected/whimsical content.
 *
 * @param {Object} article - Article with metadata
 * @return {number} Interestingness score
 */
export function calculateInterestingness( article ) {
	let score = 0;

	// Bonus for having rich visual content
	if ( article.thumbnail ) {
		score += 10;
	}

	// Bonus for moderate popularity (not too mainstream)
	// Sweet spot: 100-5000 watchers
	if ( article.watchers >= 100 && article.watchers <= 5000 ) {
		score += 15;
	} else if ( article.watchers > 5000 ) {
		// Penalize very popular articles (less "unexpected")
		score -= 5;
	} else if ( article.watchers > 0 && article.watchers < 100 ) {
		// Small bonus for lesser-known but watched articles
		score += 5;
	}

	// Bonus for longer articles (more comprehensive)
	if ( article.length > 10000 ) {
		score += 5;
	}

	// Bonus for having diverse categories
	if ( article.categories && article.categories.length > 5 ) {
		score += 10;
	}

	return score;
}

/**
 * Select featured articles for the carousel.
 * Combines direct category members and morelike results.
 *
 * @param {Array} members - Direct category members
 * @param {Array} moreLikeResults - Articles from morelike search
 * @param {number} limit - Maximum articles to return
 * @return {Array} Selected featured articles
 */
export function selectFeaturedArticles( members, moreLikeResults, limit = 10 ) {
	// Combine direct members (with images) and morelike results
	const candidates = [
		...members.filter( ( m ) => m.thumbnail ).slice( 0, 15 ).map( ( m ) => ( { ...m, source: 'direct' } ) ),
		...moreLikeResults.filter( ( m ) => m.thumbnail ).map( ( m ) => ( { ...m, source: 'morelike' } ) )
	];

	// Remove duplicates
	const seen = new Set();
	const unique = candidates.filter( ( c ) => {
		if ( seen.has( c.title ) ) {
			return false;
		}
		seen.add( c.title );
		return true;
	} );

	// Score and sort
	const scored = unique.map( ( a ) => ( {
		...a,
		interestScore: calculateInterestingness( a )
	} ) );

	scored.sort( ( a, b ) => b.interestScore - a.interestScore );

	// Return top candidates with some variety
	// Ensure we have a mix of direct and morelike if possible
	const directCount = Math.min( Math.ceil( limit * 0.6 ), scored.filter( ( a ) => a.source === 'direct' ).length );
	const moreLikeCount = limit - directCount;

	const direct = scored.filter( ( a ) => a.source === 'direct' ).slice( 0, directCount );
	const moreLike = scored.filter( ( a ) => a.source === 'morelike' ).slice( 0, moreLikeCount );

	// Interleave for variety
	const result = [];
	let di = 0, mi = 0;
	for ( let i = 0; i < limit && ( di < direct.length || mi < moreLike.length ); i++ ) {
		if ( i % 2 === 0 && di < direct.length ) {
			result.push( direct[ di++ ] );
		} else if ( mi < moreLike.length ) {
			result.push( moreLike[ mi++ ] );
		} else if ( di < direct.length ) {
			result.push( direct[ di++ ] );
		}
	}

	return result;
}

/**
 * Filter categories to find the most interesting ones for an article.
 * Removes generic/administrative categories.
 *
 * @param {string[]} categories - Category names
 * @param {number} limit - Maximum to return
 * @return {string[]} Filtered interesting categories
 */
export function filterInterestingCategories( categories, limit = 5 ) {
	const boring = [
		/^\d{4} births$/,
		/^\d{4} deaths$/,
		/^Living people$/i,
		/^[A-Z][a-z]+ stubs$/,
		/^Articles /i,
		/^All articles/i,
		/^CS1 /i,
		/^Webarchive /i,
		/^Pages /i,
		/^Wikipedia /i,
		/^Use /i,
		/^People from /i,
		/^\d{4}s? in /i,
		/people of .* descent$/i
	];

	return categories
		.filter( ( cat ) => !boring.some( ( pattern ) => pattern.test( cat ) ) )
		.slice( 0, limit );
}

/**
 * Get images from an article for derivative content display.
 *
 * @param {string} title - Article title
 * @param {number} limit - Maximum images to fetch
 * @return {Promise<Array>} Article images with metadata
 */
export async function getArticleImages( title, limit = 10 ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: title,
		generator: 'images',
		gimlimit: limit.toString(),
		prop: 'imageinfo',
		iiprop: 'url|size|extmetadata',
		iiurlwidth: '600',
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

	return pages
		.filter( ( p ) => p.imageinfo?.[ 0 ] && !p.title.includes( '.svg' ) )
		.map( ( page ) => {
			const info = page.imageinfo[ 0 ];
			const meta = info.extmetadata || {};
			return {
				title: page.title.replace( 'File:', '' ),
				url: info.thumburl || info.url,
				width: info.thumbwidth || info.width,
				height: info.thumbheight || info.height,
				description: meta.ImageDescription?.value || null
			};
		} )
		.filter( ( img ) => img.width > 100 && img.height > 100 )
		.slice( 0, limit );
}

/**
 * Get Wikidata factoids (interesting statements) for an article.
 *
 * @param {string} wikidataId - Wikidata entity ID (e.g., 'Q483407')
 * @return {Promise<Array>} Array of factoid objects with label and value
 */
export async function getWikidataFactoids( wikidataId ) {
	if ( !wikidataId ) {
		return [];
	}

	// Properties that make interesting factoids
	const interestingProps = [
		'P569', // date of birth
		'P570', // date of death
		'P19', // place of birth
		'P20', // place of death
		'P27', // country of citizenship
		'P106', // occupation
		'P136', // genre
		'P264', // record label
		'P571', // inception/founded
		'P576', // dissolved
		'P17', // country
		'P131', // located in
		'P276', // location
		'P127', // owned by
		'P749', // parent organization
		'P1411', // nominated for
		'P166', // award received
		'P800', // notable work
		'P1303', // instrument
		'P412', // voice type
		'P527', // has part (members)
		'P463', // member of
		'P937', // work location
		'P140', // religion
		'P69', // educated at
		'P108', // employer
		'P26', // spouse
		'P40', // child
		'P22', // father
		'P25', // mother
		'P1449' // nickname
	];

	const propsFilter = interestingProps.map( ( p ) => `wdt:${ p }` ).join( '|' );

	const query = `
		SELECT ?propLabel ?valueLabel ?value WHERE {
			wd:${ wikidataId } ?prop ?value .
			?property wikibase:directClaim ?prop .
			FILTER( ?prop IN ( ${ interestingProps.map( ( p ) => `wdt:${ p }` ).join( ', ' ) } ) )
			SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
		}
		LIMIT 20
	`;

	const url = `https://query.wikidata.org/sparql?query=${ encodeURIComponent( query ) }`;

	try {
		const response = await fetch( url, {
			headers: {
				Accept: 'application/json',
				'User-Agent': USER_AGENT
			}
		} );

		if ( !response.ok ) {
			return [];
		}

		const data = await response.json();
		const bindings = data.results?.bindings || [];

		// Group and dedupe
		const factoids = [];
		const seen = new Set();

		for ( const row of bindings ) {
			const label = row.propLabel?.value;
			const value = row.valueLabel?.value;

			if ( !label || !value || value.startsWith( 'Q' ) || value.startsWith( 'http' ) ) {
				continue;
			}

			const key = `${ label }:${ value }`;
			if ( seen.has( key ) ) {
				continue;
			}
			seen.add( key );

			factoids.push( { label, value } );
		}

		return factoids.slice( 0, 8 );
	} catch ( e ) {
		console.error( 'Failed to fetch Wikidata factoids:', e );
		return [];
	}
}

/**
 * Get Wikidata ID for an article.
 *
 * @param {string} title - Article title
 * @return {Promise<string|null>} Wikidata entity ID
 */
export async function getArticleWikidataId( title ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: title,
		prop: 'pageprops',
		ppprop: 'wikibase_item',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;

	try {
		const response = await fetch( url, {
			headers: { 'Api-User-Agent': USER_AGENT }
		} );

		if ( !response.ok ) {
			return null;
		}

		const data = await response.json();
		const pages = Object.values( data.query?.pages || {} );
		return pages[ 0 ]?.pageprops?.wikibase_item || null;
	} catch {
		return null;
	}
}

/**
 * Get categories that an article belongs to.
 *
 * @param {string} title - Article title
 * @param {number} limit - Maximum categories to fetch
 * @return {Promise<Array>} Categories with titles
 */
export async function getArticleCategories( title, limit = 20 ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: title,
		prop: 'categories',
		cllimit: limit.toString(),
		clshow: '!hidden',
		format: 'json',
		origin: '*'
	} );

	const url = `https://${ WIKI_LANG }.wikipedia.org/w/api.php?${ params }`;

	try {
		const response = await fetch( url, {
			headers: { 'Api-User-Agent': USER_AGENT }
		} );

		if ( !response.ok ) {
			return [];
		}

		const data = await response.json();
		const pages = Object.values( data.query?.pages || {} );
		const categories = pages[ 0 ]?.categories || [];

		return categories
			.map( ( cat ) => ( {
				title: cat.title.replace( 'Category:', '' )
			} ) )
			.filter( ( cat ) => !isBoringCategory( cat.title ) );
	} catch ( e ) {
		console.warn( 'Failed to fetch article categories:', e );
		return [];
	}
}

/**
 * Get a longer extract for an article.
 *
 * @param {string} title - Article title
 * @return {Promise<string|null>} Article extract
 */
export async function getArticleExtract( title ) {
	const params = new URLSearchParams( {
		action: 'query',
		titles: title,
		prop: 'extracts',
		exintro: '1',
		explaintext: '1',
		exchars: '800',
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
	return pages[ 0 ]?.extract || null;
}

/**
 * Get all explore data for a category.
 * Fetches category members, related articles, and Commons media.
 *
 * @param {string} categoryTitle - Category title (without "Category:" prefix)
 * @param {string} wikidataId - Wikidata ID of the category
 * @param {Array} members - Pre-fetched category members
 * @return {Promise<Object>} Complete explore data
 */
export async function getExploreData( categoryTitle, wikidataId, members ) {
	// Get seeds for morelike search - prioritize top-scored members with images
	const seeds = members
		.filter( ( m ) => m.thumbnail )
		.slice( 0, 5 )
		.map( ( m ) => m.title );

	// Fetch in parallel: morelike articles and Commons media
	const [ moreLikeResults, commonsCategory ] = await Promise.all( [
		seeds.length > 0 ? getMoreLikeArticles( seeds, 30 ) : Promise.resolve( [] ),
		wikidataId ? getCommonsCategoryForWikidata( wikidataId ) : Promise.resolve( null )
	] );

	// Fetch Commons media if we found a category
	let commonsMedia = [];
	if ( commonsCategory ) {
		commonsMedia = await getCommonsMedia( commonsCategory, 30 );
	}

	// Select featured articles for carousel
	const featuredArticles = selectFeaturedArticles( members, moreLikeResults, 12 );

	// Get related articles (from morelike, excluding category members)
	const memberTitles = new Set( members.map( ( m ) => m.title ) );
	const relatedArticles = moreLikeResults
		.filter( ( a ) => !memberTitles.has( a.title ) && a.thumbnail )
		.map( ( a ) => ( {
			...a,
			interestScore: calculateInterestingness( a )
		} ) )
		.sort( ( a, b ) => b.interestScore - a.interestScore )
		.slice( 0, 12 );

	return {
		categoryTitle,
		featuredArticles,
		relatedArticles,
		commonsCategory,
		commonsMedia,
		moreLikeResults
	};
}

/**
 * Get related categories for vertical navigation in explore mode.
 * Combines subcategories, sibling categories, and article-specific categories.
 *
 * @param {string} categoryTitle - Current category title
 * @param {Array} parentCategories - Parent categories of current category
 * @param {Array} subcategories - Subcategories of current category
 * @param {Array} articleCategories - Categories of the active article (optional)
 * @param {number} limit - Maximum categories to return
 * @return {Promise<Object>} Object with upCategories and downCategories arrays
 */
export async function getRelatedCategories( categoryTitle, parentCategories, subcategories, articleCategories = [], limit = 8 ) {
	// Categories for going "up" - parent categories, filtered for interest
	const upCategories = ( parentCategories || [] )
		.filter( ( cat ) => !isBoringCategory( cat.title ) )
		.slice( 0, 3 )
		.map( ( cat ) => ( {
			...cat,
			direction: 'up',
			relation: 'parent'
		} ) );

	// Build a set of article category titles for boosting
	const articleCatTitles = new Set(
		( articleCategories || [] ).map( ( c ) => c.title.toLowerCase() )
	);

	// For going "down" - mix subcategories, siblings, and article categories
	let downCandidates = [];

	// Add subcategories - boost if the active article is also in that category
	const filteredSubcats = ( subcategories || [] )
		.filter( ( cat ) => !isBoringCategory( cat.title ) )
		.slice( 0, 20 );

	downCandidates.push( ...filteredSubcats.map( ( cat ) => {
		const baseScore = scoreCategoryInterest( cat.title );
		// Big boost if the active article is in this subcategory
		const articleBoost = articleCatTitles.has( cat.title.toLowerCase() ) ? 5 : 0;
		return {
			...cat,
			relation: articleBoost > 0 ? 'article-subcategory' : 'subcategory',
			score: baseScore + articleBoost
		};
	} ) );

	// Fetch sibling categories (other children of first parent)
	if ( parentCategories?.length > 0 ) {
		try {
			const siblingCats = await fetchSiblingCategories(
				parentCategories[ 0 ].title,
				categoryTitle,
				15
			);
			downCandidates.push( ...siblingCats.map( ( cat ) => {
				const baseScore = scoreCategoryInterest( cat.title ) + 1;
				const articleBoost = articleCatTitles.has( cat.title.toLowerCase() ) ? 5 : 0;
				return {
					...cat,
					relation: articleBoost > 0 ? 'article-sibling' : 'sibling',
					score: baseScore + articleBoost
				};
			} ) );
		} catch ( e ) {
			console.warn( 'Failed to fetch sibling categories:', e );
		}
	}

	// Add article-specific categories that aren't the current category
	// These provide contextual navigation based on the active article
	const existingTitles = new Set( downCandidates.map( ( c ) => c.title.toLowerCase() ) );
	existingTitles.add( categoryTitle.toLowerCase() );

	for ( const cat of ( articleCategories || [] ) ) {
		if ( !existingTitles.has( cat.title.toLowerCase() ) && !isBoringCategory( cat.title ) ) {
			downCandidates.push( {
				...cat,
				relation: 'article-category',
				score: scoreCategoryInterest( cat.title ) + 3 // Boost article categories
			} );
			existingTitles.add( cat.title.toLowerCase() );
		}
	}

	// Dedupe and sort by score
	const seen = new Set( [ categoryTitle.toLowerCase() ] );
	const downCategories = downCandidates
		.filter( ( cat ) => {
			const key = cat.title.toLowerCase();
			if ( seen.has( key ) ) {
				return false;
			}
			seen.add( key );
			return true;
		} )
		.sort( ( a, b ) => ( b.score || 0 ) - ( a.score || 0 ) )
		.slice( 0, limit )
		.map( ( cat ) => ( { ...cat, direction: 'down' } ) );

	return {
		upCategories,
		downCategories,
		hasUp: upCategories.length > 0,
		hasDown: downCategories.length > 0
	};
}

/**
 * Fetch sibling categories (other subcategories of the same parent).
 *
 * @param {string} parentTitle - Parent category title
 * @param {string} excludeTitle - Current category to exclude
 * @param {number} limit - Max siblings to fetch
 * @return {Promise<Array>} Sibling categories
 */
async function fetchSiblingCategories( parentTitle, excludeTitle, limit = 15 ) {
	const params = new URLSearchParams( {
		action: 'query',
		list: 'categorymembers',
		cmtitle: `Category:${ parentTitle }`,
		cmtype: 'subcat',
		cmlimit: ( limit + 5 ).toString(), // Fetch extra to account for filtering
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
	const members = data.query?.categorymembers || [];

	return members
		.map( ( cat ) => ( {
			pageid: cat.pageid,
			title: cat.title.replace( 'Category:', '' )
		} ) )
		.filter( ( cat ) =>
			cat.title.toLowerCase() !== excludeTitle.toLowerCase() &&
			!isBoringCategory( cat.title )
		)
		.slice( 0, limit );
}

/**
 * Check if a category title suggests it's uninteresting for exploration.
 *
 * @param {string} title - Category title
 * @return {boolean} True if category seems boring
 */
function isBoringCategory( title ) {
	const boringPatterns = [
		/^[0-9]{4}s?\b/i, // Years like "2020" or "1990s"
		/\b(births|deaths)\b/i,
		/\b(stub|stubs)\b/i,
		/\barticles\b/i,
		/\bpages\b/i,
		/\bwikipedia\b/i,
		/\bwikiproject\b/i,
		/\bmaintenance\b/i,
		/\bneeding\b/i,
		/\blacking\b/i,
		/\bwith missing\b/i,
		/\bby country\b/i,
		/\bby year\b/i,
		/\bby decade\b/i,
		/\bby nationality\b/i,
		/\blists of\b/i,
		/\bpeople from\b/i,
		/^CS1\b/i,
		/^All\s/i,
		/^Use\s/i
	];

	return boringPatterns.some( ( pattern ) => pattern.test( title ) );
}

/**
 * Score a category's interest level based on its title.
 *
 * @param {string} title - Category title
 * @return {number} Interest score (higher = more interesting)
 */
function scoreCategoryInterest( title ) {
	let score = 5; // Base score

	// Boost for evocative/specific terms
	const interestingTerms = [
		/\b(fictional|legendary|mythical)\b/i,
		/\b(secret|hidden|mysterious)\b/i,
		/\b(famous|notable|influential)\b/i,
		/\b(unusual|strange|bizarre)\b/i,
		/\b(artistic|creative|cultural)\b/i,
		/\b(historic|ancient|medieval)\b/i,
		/\b(experimental|avant-garde)\b/i
	];

	for ( const pattern of interestingTerms ) {
		if ( pattern.test( title ) ) {
			score += 2;
		}
	}

	// Penalize very generic titles
	if ( title.length < 10 ) {
		score -= 1;
	}

	// Penalize titles with just "in" connections (e.g., "Rock music in Canada")
	if ( /\bin\s+[A-Z]/i.test( title ) ) {
		score -= 2;
	}

	return score;
}
