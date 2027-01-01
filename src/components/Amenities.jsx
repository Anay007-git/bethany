import TiltCard from './3d/TiltCard';
import Icon from './ui/Icon';

const amenitiesList = [
    { icon: 'mountain', wide: true, title: 'Misty hills from the terrace', desc: 'Sweeping views of the wooded mountain ridges, seen from the room balconies and the private sun terrace.' },
    { icon: 'leaf', wide: true, title: 'A farm-to-table kitchen', desc: 'Wholesome meals cooked by your hosts with fresh local produce, vegetarian or non-vegetarian.' },
    { icon: 'wifi', title: 'High-speed Wi-Fi', desc: 'Stable in every room and out in the garden.' },
    { icon: 'droplet', title: 'Hot water, day and night', desc: 'Modern en-suite bathrooms with geysers.' },
    { icon: 'sparkle', title: 'Daily housekeeping', desc: 'Fresh linen, warm blankets and hill-station duvets.' },
    { icon: 'car', title: 'Parking on the grounds', desc: 'Private and secure, with easy access for cabs.' },
    { icon: 'tree', wide: true, title: "Walks through Dr. Graham's Homes", desc: 'Step out into pine-shaded trails and the historic school campus.' },
    { icon: 'cup', wide: true, title: 'First tea at sunrise', desc: 'Darjeeling and Kalimpong orthodox tea, served while the peaks change colour.' },
];

const Amenities = () => (
    <section id="amenities" className="amenities3d">
        <div className="container">
            <div className="section-header" data-reveal>
                <h2>Simple comforts, done properly</h2>
                <p>The calm of the hills, with everything you need to settle in for a few days.</p>
            </div>
            <div className="amenity-grid">
                {amenitiesList.map((item) => (
                    <TiltCard key={item.title} className={`amenity ${item.wide ? 'wide' : ''}`}>
                        <span className="icon-well raised"><Icon name={item.icon} size={item.wide ? 30 : 24} /></span>
                        <h3>{item.title}</h3>
                        <p>{item.desc}</p>
                    </TiltCard>
                ))}
            </div>
        </div>
    </section>
);

export default Amenities;
