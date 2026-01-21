import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '@/views/HomeView.vue';
import ArticleView from '@/views/ArticleView.vue';
import CategoryView from '@/views/CategoryView.vue';
import CategoryExploreView from '@/views/CategoryExploreView.vue';

const routes = [
	{
		path: '/',
		name: 'home',
		component: HomeView
	},
	{
		path: '/wiki/:title',
		name: 'article',
		component: ArticleView
	},
	{
		path: '/category/:title',
		name: 'category',
		component: CategoryView
	},
	{
		path: '/category/:title/explore',
		name: 'category-explore',
		component: CategoryExploreView
	}
];

const router = createRouter( {
	history: createWebHistory(),
	routes
} );

export default router;
