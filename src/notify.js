import { Notyf } from "notyf";

let instance = null;

// One shared Notyf instance (one toast container) for the whole app.
export function notify() {
    if (!instance)
        instance = new Notyf({
            // "info" is for notes that are neither a success nor an error: notify().open({ type: "info", message }).
            types: [{ type: "info", background: "#2b2b30", icon: false }],
        });
    return instance;
}
