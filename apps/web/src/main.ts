import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { i18n } from './i18n';
import router from './router';
import { vBackdropClose } from './directives/backdropClose';
import './styles/main.css';

const app = createApp(App);

app.use(createPinia());
app.use(router);
app.use(i18n);
app.directive('backdrop-close', vBackdropClose);
app.mount('#app');
