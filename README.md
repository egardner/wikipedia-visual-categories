# Visual Categories

A Wikipedia reader prototype that reimagines category exploration. Instead of plain lists, categories become visual, browsable experiences that surface the most interesting content and connections.

## Features

- **Visual category pages** - Hero images, featured article highlights, and image-rich grids
- **Smart category ranking** - Surfaces the most exploration-worthy categories on article pages
- **Real Wikipedia content** - Fetches articles directly from Wikipedia's REST API
- **Wikidata integration** - Enriches categories with structured knowledge graph data
- **Dark mode support** - System preference detection with URL override
- **Wikimedia design system** - Built with [Codex](https://doc.wikimedia.org/codex/latest/) components

## Quick Start

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

## How It Works

### The Problem

Wikipedia categories are powerful but underutilized. Every article belongs to multiple categories, but they're buried at the bottom of the page and displayed as plain text lists. This project explores how to make categories a first-class navigation experience.

### Category Ranking Algorithm

When viewing an article, the Exploration Panel shows relevant categories ranked by "exploration value" - how useful they are for discovering related content.

#### Step 1: Fetch and Filter

- Retrieves all categories for the current article via Wikipedia API
- Filters out hidden/maintenance categories (e.g., "Articles needing citations")

#### Step 2: Enrich with Wikidata

For each category, fetches structured metadata from Wikidata:

- **P301 (main topic)** - The concept a category represents. "Category:Jazz musicians" has main topic "Jazz music" (Q8341)
- **P971 (category combines)** - Topics that intersect to form the category. "Category:American jazz pianists" combines "United States", "jazz", and "pianist"

Categories with Wikidata links tend to be well-maintained and conceptually coherent.

#### Step 3: Score Categories

Each category receives a score based on multiple signals:

**Positive signals:**
| Signal | Points | Rationale |
|--------|--------|-----------|
| Has P301 main topic | +3 | Well-structured, links to knowledge graph |
| Has meaningful P971 combined topics | +2 | Rich semantic connections |
| Member count 20-500 | +1 | "Goldilocks zone" - specific but not lonely |
| High concept richness | +0.5-2 | Main topic has many Wikidata properties |

**Filters (score = 0):**
- Hidden categories
- Too broad (>5,000 members)
- Too narrow (<5 members)
- Birth/death year categories ("1989 births")
- "Living people"
- Stub categories

**Penalties:**
- "People of X descent" categories (-1)
- "People from X" geographic categories (-0.5)

#### Step 4: Display

The top 15 categories (score > 0) appear in the Exploration Panel, showing:
- Category name with link to visual category page
- Member count
- Combined topics as tags (when available)

### Visual Category Pages

When you click through to a category, you see:

1. **Hero section** - Large image from Wikidata (via P301 → P18 image property)
2. **Featured articles** - Wikipedia's Featured and Good articles highlighted prominently
3. **Notable articles** - High-importance articles based on watchers and article length
4. **Subcategories** - Easy navigation to related categories
5. **Visual grid** - All articles with images in an alphabetically-sorted, paginated grid
6. **Text list** - Articles without images in a compact two-column list

### Article Topics (ML-based)

Alongside categories, the Exploration Panel shows topic predictions from Wikimedia's [Lift Wing](https://wikitech.wikimedia.org/wiki/Machine_Learning/LiftWing) ML service. These are broad topic areas (e.g., "Culture.Music", "Geography.Europe") predicted from article outlinks.

## Project Structure

```
src/
├── components/
│   ├── AppHeader.vue        # Search bar and navigation
│   ├── AppFooter.vue        # License and branding
│   ├── ArticleSearch.vue    # Wikipedia search with autocomplete
│   └── ExplorationPanel.vue # Category/topic sidebar on articles
├── services/
│   ├── wikipedia.js         # Wikipedia REST API client
│   └── categories.js        # Category ranking algorithm
├── views/
│   ├── HomeView.vue         # Landing page
│   ├── ArticleView.vue      # Article display with exploration panel
│   └── CategoryView.vue     # Visual category page
├── composables/
│   └── useColorMode.js      # Dark mode detection
├── config.js                # Language and skin settings
├── router.js                # Vue Router setup
└── main.js                  # Application entry point
```

## Configuration

Edit `src/config.js` to customize:

```javascript
// Wikipedia language edition (e.g., 'en', 'de', 'fr', 'es', 'ja')
export const WIKI_LANG = 'en';

// Skin: 'desktop' (Vector 2022) or 'mobile' (Minerva)
export const WIKI_SKIN = 'desktop';

// Whether sections start expanded in mobile skin
export const WIKI_SECTIONS_EXPANDED = false;
```

### Dark Mode

Dark mode is supported via:

1. **System preference** - Automatically detects `prefers-color-scheme: dark`
2. **URL parameter** - Add `?color-mode=dark` to force dark mode

## Deployment

This is a static site with no server-side requirements.

### Netlify

1. Connect your repository to Netlify
2. Set build command: `npm run build`
3. Set publish directory: `dist`

The included `public/_redirects` file handles SPA routing.

### Vercel

```bash
npm i -g vercel
vercel
```

## APIs Used

| API | Purpose |
|-----|---------|
| Wikipedia REST API | Article HTML content |
| Wikipedia Action API | Categories, search, page metadata, images |
| Wikidata SPARQL | Category enrichment (P301, P971, P18) |
| Wikimedia Lift Wing | Article topic predictions |
| Commons API | Image thumbnails |

Please follow the [Wikimedia API etiquette](https://www.mediawiki.org/wiki/API:Etiquette).

## Tech Stack

- [Vue 3](https://vuejs.org/) with Composition API
- [Vite](https://vitejs.dev/) for development and builds
- [Vue Router](https://router.vuejs.org/) for client-side routing
- [Codex](https://doc.wikimedia.org/codex/latest/) - Wikimedia's design system
- [Less](https://lesscss.org/) for CSS preprocessing

## License

MIT
