import { Notyf } from "notyf";

let instance = null;

// One shared Notyf instance (one toast container) for the whole app.
export function notify() {
    if (!instance)
        instance = new Notyf({
            // "info" is for notes that are neither a success nor an error: notify().open({ type: "info", message }).
            types: [{ type: "info", background: "var(--ah-haze)", icon: false }],
        });
    return instance;
}
