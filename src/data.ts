import pairsJson from '../data/pairs.json';
import sourcesJson from '../data/sources.json';
import leonidaJson from '../data/leonida.geojson?raw';
import cpsJson from '../data/control-points.json';
import type { ControlPoint, LngLat, XY } from './lib/geo';

export type Confidence = 'high' | 'medium' | 'low';
export type Category =
  | 'region'
  | 'landmark'
  | 'hotel'
  | 'nightlife'
  | 'sports'
  | 'transit'
  | 'civic'
  | 'business'
  | 'bridge';
export type Region = 'Vice City' | 'Leonida Keys' | 'Grassrivers' | 'Ambrosia' | 'Port Gellhorn' | 'Mount Kalaga';

export interface Pair {
  id: string;
  gameName: string;
  realName: string;
  category: Category;
  region: Region;
  confidence: Confidence;
  real: LngLat;
  game: XY;
  offMap?: boolean;
  address?: string;
  wiki?: string;
  summary: string;
  sources: string[];
}

export interface Source {
  title: string;
  url: string;
}

export const PAIRS = pairsJson as Pair[];
export const SOURCES = sourcesJson as Record<string, Source>;
export const LEONIDA = JSON.parse(leonidaJson) as GeoJSON.FeatureCollection;
export const CONTROL_POINTS = cpsJson as ControlPoint[];
export const PAIR_BY_ID = new Map(PAIRS.map((p) => [p.id, p]));

export const CATEGORIES: Record<Category, { label: string; icon: string }> = {
  region: { label: 'Regions', icon: '🗺️' },
  landmark: { label: 'Landmarks', icon: '🏙️' },
  hotel: { label: 'Hotels', icon: '🏨' },
  nightlife: { label: 'Nightlife', icon: '🪩' },
  sports: { label: 'Sports', icon: '🏟️' },
  transit: { label: 'Transit', icon: '✈️' },
  civic: { label: 'Civic & arts', icon: '🎭' },
  business: { label: 'Businesses', icon: '🏪' },
  bridge: { label: 'Bridges', icon: '🌉' },
};

export const CONFIDENCE: Record<Confidence, { label: string; blurb: string }> = {
  high: { label: 'High', blurb: 'Visible in Rockstar footage and matched by two or more outlets, or unmistakable.' },
  medium: { label: 'Medium', blurb: "One outlet's side-by-side comparison." },
  low: { label: 'Low', blurb: 'Composite, loose, or speculative match.' },
};

export const REGIONS: Region[] = ['Vice City', 'Leonida Keys', 'Grassrivers', 'Ambrosia', 'Port Gellhorn', 'Mount Kalaga'];

export const REGION_COLORS: Record<Region, string> = {
  'Vice City': '#ff3fa4',
  'Leonida Keys': '#25d9ff',
  Grassrivers: '#3ddc84',
  Ambrosia: '#ffb347',
  'Port Gellhorn': '#b388ff',
  'Mount Kalaga': '#9ccc65',
};

export const TOUR = [
  'ocean-drive',
  'hotel-boardwalk',
  'hotel-dixon',
  'causeways',
  'sahara-arena',
  'downtown-skyline',
  'galina-opera',
  'wynwood',
  'fleeca-field',
  'vcia',
  'grassrivers',
  'seven-mile-bridge',
];
