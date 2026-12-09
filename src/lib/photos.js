// Bundled event photos shared by mock and real API modes. Unknown ids use the UI placeholder.
// Profile photos are served separately and never resolved here.
//
// The photos are the stand-ins used in Figma (image library, node 102-2857):
// free-licence files from Wikimedia Commons, downloaded in colour and resized.
// The site makes the red duotone, soft mono and faded looks from each one.
// The SB19 file is cropped above the photographer's watermark; the credit
// stays visible on the image.
// TODO: replace with licensed press photos for production.
import sb19Crimzone from "../assets/photos/sb19-crimzone.jpg";
import bini from "../assets/photos/bini.jpg";
import ivOfSpades from "../assets/photos/iv-of-spades.jpg";
import benAndBen from "../assets/photos/ben-and-ben.jpg";
import crowd from "../assets/photos/crowd.jpg";
import comedy from "../assets/photos/comedy.jpg";
import band from "../assets/photos/band.jpg";
import vipGate from "../assets/photos/vip-gate.jpg";
import vipPit from "../assets/photos/vip-pit.jpg";
import vipBar from "../assets/photos/vip-bar.jpg";
import skybox from "../assets/photos/skybox.jpg";
import after from "../assets/photos/after.jpg";
import standIn from "../assets/photo-standin.svg";

const photo = (id, src, alt, author, license, sourceUrl) => ({
    id,
    src,
    alt,
    credit: { author, license, edited: true, sourceUrl },
});

export const mockPhotos = [
    photo(
        "sb19-crimzone",
        sb19Crimzone,
        "SB19 performing on stage",
        "Aprienne JC",
        "CC BY 2.0",
        "https://commons.wikimedia.org/wiki/File:SB19_performing_Crimzone_at_the_Pagtatag!_World_Tour,_2023.jpg",
    ),
    photo(
        "bini",
        bini,
        "BINI performing on stage",
        "Monkinvideos",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:BINI-from-binified-concert-2025-0D1A5041.jpg",
    ),
    photo(
        "iv-of-spades",
        ivOfSpades,
        "IV of Spades on stage",
        "Estrerarazorblackmanklyde",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:Iv-of-spades-live-at-moa-2025.jpg",
    ),
    photo(
        "ben-and-ben",
        benAndBen,
        "Ben&Ben on stage",
        "Patrick Cristiano",
        "CC BY 4.0",
        "https://commons.wikimedia.org/wiki/File:Ed_Sheeran_and_Ben%26Ben_in_Manila.jpg",
    ),
    photo(
        "crowd",
        crowd,
        "A crowd at an outdoor concert",
        "Hariboneagle927",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:U2_in_Manila_201848.jpg",
    ),
    photo(
        "comedy",
        comedy,
        "An empty comedy club stage",
        "Carlos Delgado",
        "CC BY-SA 3.0",
        "https://commons.wikimedia.org/wiki/File:Stand-up_comedy_-_Stage.jpg",
    ),
    photo(
        "band",
        band,
        "A drum kit and guitars on a stage",
        "goatling",
        "CC BY-SA 2.0",
        "https://commons.wikimedia.org/wiki/File:Band_set-up_onstage_Lincoln_Hall_Chicago_IL_October_2012.jpg",
    ),
    photo(
        "vip-gate",
        vipGate,
        "People queuing at a venue gate",
        "Benlisquare",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:Wristband_check_at_day_1_of_Comiket_104.jpg",
    ),
    photo(
        "vip-pit",
        vipPit,
        "Stage lights over the pit",
        "PinkBeachPlanet",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:Beach-Please-2022-crowd-stage-lights-night-performance.jpg",
    ),
    photo(
        "vip-bar",
        vipBar,
        "A busy bar",
        "Kenneth C. Zirkel",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:Green_Mill_Cocktail_Lounge_interior.jpg",
    ),
    photo(
        "skybox",
        skybox,
        "An arena seen from the upper tier",
        "Ken Lund",
        "CC BY-SA 2.0",
        "https://commons.wikimedia.org/wiki/File:Demmer_Family_Pavilion,_Spartan_Stadium,_Home_of_the_Michigan_State_University_Spartans,_East_Lansing,_Michigan_(21533584379).jpg",
    ),
    photo(
        "after",
        after,
        "People filming a show on phones",
        "PattayaPatrol",
        "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:DSC_6202_Audience_members_hold_up_smartphones_to_capture_a_live_event_screens_glowing_in_the_dim_venue.jpg",
    ),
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

export function withBundledPhotos(event) {
    if (!event) return event;
    return {
        ...event,
        photo: event.photo ?? getPhoto(event.photoId),
        ...(event.tiers
            ? {
                  tiers: event.tiers.map((tier) => ({
                      ...tier,
                      photo: tier.photo ?? getPhoto(tier.photoId),
                  })),
              }
            : {}),
    };
}
