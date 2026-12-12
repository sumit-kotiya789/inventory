import { router } from 'expo-router';

/** Back, or to the stock list when there is nothing to go back to (a web page opened directly or refreshed). */
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
