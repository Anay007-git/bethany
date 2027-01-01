/* The road and its stops. No three.js here: the page needs this before the 3D world loads. */

export const roadRadius = (a) => 25 + 3.4 * Math.sin(a * 2 + 0.6) + 1.8 * Math.cos(a * 3);
export const onRoad = (a, offset = 0) => {
    const r = roadRadius(a) + offset;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
};

export const LIMIT = 37.4; // the parapet: as far as the jeep may go

/* Places to drive to. id is the page section each one opens. */
export const PLACES = [
    { id: 'rooms', x: 0, z: 13.5, sign: 'Suites', title: 'The suites', text: 'Four private rooms: Zion, Sion, Carmel and Jordan.', action: 'See the suites' },
    { id: 'booking', ...onRoad(0.72, 6), sign: 'Book', title: 'Orange stall', text: 'Kalimpong oranges up front, your dates inside.', action: 'Check dates' },
    { id: 'gallery', ...onRoad(-0.5, 6), sign: 'Gallery', title: 'The viewpoint', text: 'Stop for the view, then see it in our photographs.', action: 'Open the gallery' },
    { id: 'reviews', ...onRoad(-1.62, 6), sign: 'Reviews', title: 'The stupa', text: 'Kind words from guests, carried on the wind.', action: 'Read the reviews' },
    { id: 'amenities', ...onRoad(-2.55, -7), sign: 'Comforts', title: 'The tea garden', text: 'Home-cooked meals, a bonfire and slow mornings.', action: 'See what is included' },
    { id: 'contact', ...onRoad(2.5, 6), sign: 'Contact', title: 'The post box', text: 'Write, call or find your way up the hill.', action: 'Get in touch' },
].map((p) => {
    // The sign stands at the roadside just before the stop, facing the way the jeep comes
    const a = Math.atan2(p.z, p.x) + (p.id === 'booking' ? 0.36 : 0.2), side = p.id === 'amenities' || p.id === 'rooms' ? -4.2 : 4.2;
    return { ...p, radius: 4.2, post: { ...onRoad(a, side), turn: Math.atan2(-Math.sin(a), Math.cos(a)) } };
});
