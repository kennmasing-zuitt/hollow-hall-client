// Mock photo records until the real API exists. Events (EBS-4+) refer to a
// photo by id. The API client stays the single entry point for pages.
//
// TODO(EBS-2): the stand-in photos from Figma (Wikimedia Commons) are not
// wired in yet: the exact Commons file URLs were not available. Every record
// uses the local placeholder image below. Replace `src` with the real files,
// then with licensed press photos for production (the Figma note says so).
import standIn from "../assets/photo-standin.svg";

// Authors and licences are copied from the credit line in Figma 102-2857.
const stage = (id, author, license, alt) => ({
    id,
    src: standIn,
    alt,
    // TODO(EBS-2): add sourceUrl / licenseUrl with the real Commons file.
    credit: { author, license, edited: true },
});

export const mockPhotos = [
    stage("sb19-crimzone", "Aprienne JC", "CC BY 2.0", "SB19 performing on stage"),
    stage("bini", "Monkinvideos", "CC BY-SA 4.0", "BINI performing on stage"),
    stage("iv-of-spades", "Estrerarazorblackmanklyde", "CC BY-SA 4.0", "IV of Spades on stage"),
    stage("ben-and-ben", "Patrick Cristiano", "CC BY 4.0", "Ben&Ben on stage"),
    stage("crowd", "Hariboneagle927", "CC BY-SA 4.0", "A crowd at an outdoor concert"),
    stage("comedy", "Carlos Delgado", "CC BY-SA 3.0", "An empty comedy club stage"),
    stage("band", "goatling", "CC BY-SA 2.0", "A drum kit and guitars on a stage"),
    stage("vip-gate", "Benlisquare", "CC BY-SA 4.0", "People queuing at a venue gate"),
    stage("vip-pit", "PinkBeachPlanet", "CC BY-SA 4.0", "Stage lights over the pit"),
    stage("vip-bar", "Kenneth C. Zirkel", "CC BY-SA 4.0", "A busy bar"),
    // TODO(EBS-2): author and licence of the Skybox photo are placeholders until the real file is chosen.
    stage("skybox", "Placeholder", "CC BY-SA 4.0", "An arena seen from the upper tier"),
    stage("after", "PattayaPatrol", "CC BY-SA 4.0", "People filming a show on phones"),
    // Our own abstract light study: no credit needed.
    {
        id: "light-study",
        src: standIn,
        alt: "",
        credit: null,
    },
];

export function getPhoto(id) {
    return mockPhotos.find((photo) => photo.id === id) ?? null;
}
