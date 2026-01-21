import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '@/views/HomeView.vue';
import ArticleView from '@/views/ArticleView.vue';
import CategoryView from '@/views/CategoryView.vue';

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
	}
];

const router = createRouter( {
	history: createWebHistory(),
	routes
} );

export default router;
