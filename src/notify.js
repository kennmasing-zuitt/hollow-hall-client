import { Notyf } from "notyf";

let instance = null;

// One shared Notyf instance (one toast container) for the whole app.
export function notify() {
    if (!instance) instance = new Notyf();
    return instance;
}
