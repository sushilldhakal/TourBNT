import {
  Accessibility, ArrowUp, Baby, Backpack, Banknote, Bed, Bike, Binoculars, Bird, Bus, Calendar, Camera, Car, ChartLine, CircleCheck, CircleQuestionMark, Clock,
  CloudRain, Compass, Dumbbell, Flag, Flame, Footprints, Globe, Heart, HeartPulse, House, Info, Languages, Leaf, type LucideIcon, Luggage, Map, MapPin,
  Moon, Mountain, MountainSnow, Phone, Plane, Route, Ruler, Sailboat, Shield, ShoppingBag, Snowflake, Star, Sun, Tag, Tent, TentTree, Thermometer, Ticket, TrainFront,
  TreePine, User, UserCheck, Users, Utensils, Wallet, Waves, Weight, Wifi,
} from 'lucide-react-native';

/**
 * The website keeps the name of an icon from its own icon sets, "fa/FaHiking". The app shows the nearest icon it has,
 * and offers these, each stored under a name the website can draw. The words are for searching and for guessing others.
 */
export const FACT_ICONS: { icon: LucideIcon; name: string; words: string }[] = [
  { icon: Clock, name: 'fa/FaClock', words: 'clock time duration hour watch timer' },
  { icon: Calendar, name: 'fa/FaCalendarAlt', words: 'calendar date season day month' },
  { icon: Mountain, name: 'fa/FaMountain', words: 'mountain peak hill difficulty trek summit' },
  { icon: MountainSnow, name: 'gi/GiMountaintop', words: 'mountaintop snow altitude climb' },
  { icon: ArrowUp, name: 'fa/FaArrowUp', words: 'arrow up altitude height elevation' },
  { icon: ChartLine, name: 'fa/FaChartLine', words: 'chart line graph level trend' },
  { icon: Footprints, name: 'fa/FaHiking', words: 'hiking walking walk trekking foot steps activity' },
  { icon: Route, name: 'fa/FaRoute', words: 'route road path distance trail' },
  { icon: Ruler, name: 'fa/FaRuler', words: 'ruler length distance measure size' },
  { icon: Map, name: 'fa/FaMap', words: 'map area region' },
  { icon: MapPin, name: 'fa/FaMapMarkerAlt', words: 'marker location pin start place point' },
  { icon: Flag, name: 'fa/FaFlag', words: 'flag end finish goal' },
  { icon: Compass, name: 'fa/FaCompass', words: 'compass guide direction explore' },
  { icon: Globe, name: 'fa/FaGlobe', words: 'globe world earth country' },
  { icon: Users, name: 'fa/FaUsers', words: 'users group people team friends family' },
  { icon: User, name: 'fa/FaUser', words: 'user person single solo' },
  { icon: UserCheck, name: 'fa/FaUserCheck', words: 'guide checked leader host' },
  { icon: Baby, name: 'fa/FaChild', words: 'child children kid baby age minimum' },
  { icon: Accessibility, name: 'fa/FaWheelchair', words: 'wheelchair accessible accessibility' },
  { icon: Bed, name: 'fa/FaBed', words: 'bed hotel sleep room accommodation night' },
  { icon: House, name: 'fa/FaHome', words: 'home house lodge guesthouse homestay' },
  { icon: Tent, name: 'fa/FaCampground', words: 'campground camp tent camping' },
  { icon: TentTree, name: 'gi/GiCampingTent', words: 'forest tent camping' },
  { icon: Utensils, name: 'fa/FaUtensils', words: 'utensils food meal eat restaurant dinner lunch breakfast' },
  { icon: Bus, name: 'fa/FaBus', words: 'bus transport vehicle' },
  { icon: Car, name: 'fa/FaCar', words: 'car taxi jeep drive private' },
  { icon: Plane, name: 'fa/FaPlane', words: 'plane flight airport fly helicopter' },
  { icon: TrainFront, name: 'fa/FaTrain', words: 'train rail' },
  { icon: Bike, name: 'fa/FaBicycle', words: 'bicycle bike cycling motorcycle' },
  { icon: Sailboat, name: 'fa/FaShip', words: 'ship boat sail ferry' },
  { icon: Waves, name: 'fa/FaWater', words: 'water river lake rafting swim' },
  { icon: Languages, name: 'fa/FaLanguage', words: 'language speak translate' },
  { icon: HeartPulse, name: 'fa/FaHeartbeat', words: 'heartbeat fitness health medical' },
  { icon: Dumbbell, name: 'fa/FaDumbbell', words: 'dumbbell strength training sport' },
  { icon: Weight, name: 'fa/FaWeightHanging', words: 'weight heavy limit' },
  { icon: Sun, name: 'fa/FaSun', words: 'sun summer weather best season' },
  { icon: Moon, name: 'fa/FaMoon', words: 'moon night evening' },
  { icon: CloudRain, name: 'fa/FaCloudRain', words: 'cloud rain monsoon weather' },
  { icon: Snowflake, name: 'fa/FaSnowflake', words: 'snowflake winter cold ice snow' },
  { icon: Thermometer, name: 'fa/FaThermometerHalf', words: 'thermometer temperature' },
  { icon: Leaf, name: 'fa/FaLeaf', words: 'leaf nature eco autumn green' },
  { icon: TreePine, name: 'fa/FaTree', words: 'tree forest park jungle' },
  { icon: Bird, name: 'gi/GiEagleHead', words: 'bird eagle wildlife animal' },
  { icon: Binoculars, name: 'fa/FaBinoculars', words: 'binoculars safari view sightseeing' },
  { icon: Camera, name: 'fa/FaCamera', words: 'camera photo photography' },
  { icon: Backpack, name: 'gi/GiBackpack', words: 'backpack gear bag equipment pack' },
  { icon: Luggage, name: 'fa/FaSuitcase', words: 'suitcase luggage baggage porter' },
  { icon: Wallet, name: 'fa/FaWallet', words: 'wallet price cost pay' },
  { icon: Banknote, name: 'fa/FaMoneyBill', words: 'money cash bill dollar tip' },
  { icon: Ticket, name: 'fa/FaTicketAlt', words: 'ticket permit entry fee pass' },
  { icon: Shield, name: 'fa/FaShieldAlt', words: 'shield safety insurance secure' },
  { icon: CircleCheck, name: 'fa/FaCheckCircle', words: 'check included yes confirm' },
  { icon: CircleQuestionMark, name: 'fa/FaQuestionCircle', words: 'question help' },
  { icon: Info, name: 'fa/FaInfoCircle', words: 'info information note' },
  { icon: Star, name: 'fa/FaStar', words: 'star rating highlight' },
  { icon: Heart, name: 'fa/FaHeart', words: 'heart love honeymoon favorite' },
  { icon: Flame, name: 'fa/FaFire', words: 'fire flame hot' },
  { icon: ShoppingBag, name: 'fa/FaShoppingBag', words: 'shopping market souvenir' },
  { icon: Wifi, name: 'fa/FaWifi', words: 'wifi internet' },
  { icon: Phone, name: 'fa/FaPhone', words: 'phone call contact' },
  { icon: Tag, name: 'fa/FaTag', words: 'tag type category label' },
];

const BY_NAME = new globalThis.Map(FACT_ICONS.map((i) => [i.name, i.icon]));

/** The icon for a stored name. An unknown one is guessed from its words ("MdLocalHotel"), otherwise a plain tag. */
export function factIcon(stored: string | null | undefined): LucideIcon {
  if (!stored) return Tag;
  const name = stored.replace(':', '/');
  const exact = BY_NAME.get(name);
  if (exact) return exact;
  const words = (name.split('/').pop() ?? '').replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(' ');
  // The first word of a set's icon is the set's own name ("Md").
  const own = words.length > 1 ? (name.includes('/') ? words.slice(1) : words) : words;
  const near = own.filter((w) => w.length > 2).map((w) => FACT_ICONS.find((i) => i.words.split(' ').some((known) => known === w || (w.length > 3 && known.startsWith(w))))).find(Boolean);
  return near?.icon ?? Tag;
}

/** "fa/FaMapMarkerAlt" as "Map marker alt". */
export const iconName = (stored: string) => {
  const text = (stored.split(/[/:]/).pop() ?? '').replace(/^[A-Z][a-z]+(?=[A-Z])/, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
