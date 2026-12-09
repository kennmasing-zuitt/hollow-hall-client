import { describe, expect, it } from "vitest";
import { getPhoto, withBundledPhotos } from "../src/lib/photos.js";

describe("bundled event photos", () => {
    it("resolves event and tier ids with the original credits", () => {
        const event = withBundledPhotos({
            photoId: "sb19-crimzone",
            tiers: [{ photoId: "skybox" }],
        });
        expect(event.photo.src).toContain("sb19-crimzone.jpg");
        expect(event.photo.credit.author).toBe("Aprienne JC");
        expect(event.tiers[0].photo.src).toContain("skybox.jpg");
    });
    it("leaves unknown ids on the existing null-photo placeholder path", () => {
        expect(getPhoto("unknown")).toBeNull();
        expect(withBundledPhotos({ photoId: "unknown", tiers: [{}] }).photo).toBeNull();
        expect(withBundledPhotos({ tiers: [{}] }).tiers[0].photo).toBeNull();
    });
});
