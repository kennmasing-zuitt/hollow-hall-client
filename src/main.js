import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import "bootstrap-icons/font/bootstrap-icons.min.css";
import "notyf/notyf.min.css";
import "./styles/amplified-hollow.css";

import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router.js";
import { useAuthStore } from "./stores/auth.js";

const app = createApp(App);

app.use(createPinia());
useAuthStore().init();

app.use(router);

app.mount("#app");
