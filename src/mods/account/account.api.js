// Account profile requests. Everything goes through the single API client.
import { api } from "../../api.js";

// { firstName, lastName, email, mobile, city, memberSince }
// TODO(EBS-9): the path and the response shape are guesses until the backend exists.
export async function getProfile() {
    const { data } = await api.get("/account/profile");
    return data.profile;
}

// Saves the editable fields. Returns { profile, user } (user: the public user, for the header).
// A bad field rejects with a 422 response ({ errors: { field: message } }).
export async function updateProfile(values) {
    const { data } = await api.patch("/account/profile", values);
    return data;
}

// Uploads the profile photo (a File) as multipart form data.
// TODO(EBS-38): photo storage. The mock server accepts the file and keeps nothing.
export async function uploadPhoto(file) {
    const form = new FormData();
    form.append("photo", file);
    const { data } = await api.post("/account/profile/photo", form);
    return data;
}
