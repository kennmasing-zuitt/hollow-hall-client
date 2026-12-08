// Account profile requests. Everything goes through the single API client.
// The contract is hollow-hall-server's account module (v1.3.0).
import { api } from "../../api.js";

// GET /account/profile -> { profile: { firstName, lastName, email, mobile, city, memberSince } }
// mobile and city are "" when not set. There is no photo field: no route serves the photo yet.
export async function getProfile() {
    const { data } = await api.get("/account/profile");
    return data.profile;
}

// PATCH /account/profile. Saves the four editable fields (never the email).
// Returns { profile, user } (user: the public user, for the header). A bad field rejects with
// a 422 response ({ message, errors: { field: message } }).
export async function updateProfile(values) {
    const { data } = await api.patch("/account/profile", values);
    return data;
}

// POST /account/profile/photo: the photo (a File) as multipart form data, field "photo".
// `onProgress(fraction)` gets 0..1 while the file goes up; `signal` can cancel the upload.
// A 422 carries { message, errors: { photo } } (too big, not a JPG or PNG).
export async function uploadPhoto(file, { onProgress, signal } = {}) {
    const form = new FormData();
    form.append("photo", file);
    const { data } = await api.post("/account/profile/photo", form, {
        signal,
        onUploadProgress: onProgress
            ? (event) => {
                  if (event.total) onProgress(Math.min(1, event.loaded / event.total));
              }
            : undefined,
    });
    return data;
}
