/* The road and its stops. No three.js here: the page needs this before the 3D world loads. */

export const roadRadius = (a) => 25 + 3.4 * Math.sin(a * 2 + 0.6) + 1.8 * Math.cos(a * 3);
export const onRoad = (a, offset = 0) => {
    const r = roadRadius(a) + offset;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
};

export const LIMIT = 37.4; // the parapet: as far as the jeep may go

export const STORY_INTRO = {
    title: 'A Morning Above the Clouds',
    text: 'Follow the gravel loop around Bethany Hill. Visit all 6 family stops and spot the wild neighbours of the Darjeeling hills before nightfall.',
};

export const STORY_EPILOGUE = {
    title: 'Evening at Bethany',
    text: 'You drove every bend of the hill, heard the family story, and met the wild life of the ridges. Light the bonfire for nightfall — or come stay for real.',
};

/* Places to drive to. id is the page section each one opens. */
export const PLACES = [
    {
        id: 'rooms',
        x: 0,
        z: 13.5,
        sign: 'Suites',
        chapter: 'Chapter I',
        eyebrow: 'The Family Home',
        title: 'The suites',
        text: 'Four quiet rooms — Zion, Sion, Carmel and Jordan — sit beneath a maroon tin roof in Dr. Graham’s Homes. Mr. Wangchuck keeps the porch tea warm from dawn.',
        clue: 'Trail note: A shy barking deer often steps out along the sunny east bend.',
        action: 'See the suites',
    },
    {
        id: 'booking',
        ...onRoad(0.72, 6),
        sign: 'Book',
        chapter: 'Chapter II',
        eyebrow: 'Orchard Harvest',
        title: 'Orange stall',
        text: 'Every winter, baskets of sweet Kalimpong oranges pile up right by this bend. Go ahead — nudge the pyramid with the bumper and watch them scatter down the slope.',
        clue: 'Trail note: Look carefully past the south pines for a dark Himalayan black bear.',
        action: 'Check dates',
    },
    {
        id: 'gallery',
        ...onRoad(-0.5, 6),
        sign: 'Gallery',
        chapter: 'Chapter III',
        eyebrow: 'Eastern Ridge',
        title: 'The viewpoint',
        text: 'Clouds rise straight out of the deep valley here and drift past the brass telescope. On clear mornings the ridge line stretches blue for miles.',
        clue: 'Trail note: Look up above the valley for gliding griffons, and watch the pines for a glittering monal.',
        action: 'Open the gallery',
    },
    {
        id: 'reviews',
        ...onRoad(-1.62, 6),
        sign: 'Reviews',
        chapter: 'Chapter IV',
        eyebrow: 'Quiet Sanctuary',
        title: 'The stupa',
        text: 'Five colours of prayer flags snap in the ridge wind, carrying wishes for the families who stay and the hills that keep them safe.',
        clue: 'Trail note: A red panda likes the quiet rhododendron shade just west of the stupa.',
        action: 'Read the reviews',
    },
    {
        id: 'amenities',
        ...onRoad(-2.55, -7),
        sign: 'Comforts',
        chapter: 'Chapter V',
        eyebrow: 'Evening Hearth',
        title: 'The tea garden',
        text: 'When dusk settles over the pine slopes, the kettle gives way to a crackling bonfire, organic hill dinners and slow stories around the logs.',
        clue: 'Trail note: A troop-leader Himalayan langur perches near the far west boulders.',
        action: 'See what is included',
    },
    {
        id: 'contact',
        ...onRoad(2.5, 6),
        sign: 'Contact',
        chapter: 'Chapter VI',
        eyebrow: 'Hilltop Post',
        title: 'The post box',
        text: 'This weathered red pillar box marks the last bend home. Write, call or send your dates — the road up from Siliguri climbs right into the pines.',
        clue: 'Trail note: Check your Field Journal (J) to see every stop and hill animal you met.',
        action: 'Get in touch',
    },
].map((p) => {
    // The sign stands at the roadside just before the stop, facing the way the jeep comes
    const a = Math.atan2(p.z, p.x) + (p.id === 'booking' ? 0.36 : 0.2), side = p.id === 'amenities' || p.id === 'rooms' ? -4.2 : 4.2;
    return { ...p, radius: 4.2, post: { ...onRoad(a, side), turn: Math.atan2(-Math.sin(a), Math.cos(a)) } };
});
