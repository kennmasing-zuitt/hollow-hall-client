import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import "bootstrap-icons/font/bootstrap-icons.min.css";
import "notyf/notyf.min.css";
import "./styles/amplified-hollow.css";

import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { setUnauthorizedHandler } from "./api.js";
import { router } from "./router/index.js";
import { useAuthStore } from "./mods/auth/auth.store.js";
import { createUnauthorizedHandler } from "./router/guards.js";

const app = createApp(App);

const pinia = createPinia();
app.use(pinia);

// Ask the API who is signed in (not awaited: the page does not wait for it).
useAuthStore(pinia).loadSession();

// A 401 from the API means the session ended: go to sign-in and come back after.
setUnauthorizedHandler(createUnauthorizedHandler(router));

app.use(router);

app.mount("#app");
