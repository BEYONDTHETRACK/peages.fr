/**
 * Classe de péage d'après la marque et le modèle.
 * Règle française : classe 1 = hauteur ≤ 2 m et PTAC ≤ 3,5 t ; classe 2 = hauteur entre 2 et 3 m
 * et PTAC ≤ 3,5 t (grands fourgons, camping-cars), ou véhicule de classe 1 avec remorque/caravane ;
 * classe 3 = PL 2 essieux ; classe 4 = PL 3 essieux et plus ; classe 5 = moto.
 */
export type Classe = 1 | 2 | 3 | 4 | 5

export const CLASSES: Record<Classe, { nom: string; detail: string }> = {
  1: { nom: 'Classe 1', detail: 'Voiture, SUV, petit utilitaire (moins de 2 m de haut)' },
  2: { nom: 'Classe 2', detail: 'Grand fourgon, camping-car (2 à 3 m), ou voiture avec remorque' },
  3: { nom: 'Classe 3', detail: 'Poids lourd ou car à 2 essieux' },
  4: { nom: 'Classe 4', detail: 'Poids lourd ou car à 3 essieux et plus' },
  5: { nom: 'Classe 5', detail: 'Moto, side-car, trike' },
}

/** Modèles connus de plus de 2 m de haut (classe 2). Les autres modèles d'une marque auto sont en classe 1. */
const HAUTS: Record<string, string[]> = {
  Renault: ['Master'],
  Peugeot: ['Boxer'],
  'Citroën': ['Jumper'],
  Fiat: ['Ducato'],
  Volkswagen: ['Crafter', 'Grand California'],
  'Mercedes-Benz': ['Sprinter'],
  Ford: ['Transit (grand volume)'],
  Iveco: ['Daily'],
  Opel: ['Movano'],
  Nissan: ['Interstar', 'NV400'],
  Toyota: ['Proace Max'],
  MAN: ['TGE'],
}

const MODELES: Record<string, string[]> = {
  Renault: ['Clio', 'Captur', 'Mégane', 'Austral', 'Arkana', 'Scénic', 'Espace', 'Twingo', 'Zoé', 'Kangoo', 'Trafic', 'Master'],
  Peugeot: ['208', '2008', '308', '3008', '408', '5008', '508', 'Rifter', 'Partner', 'Expert', 'Boxer'],
  'Citroën': ['C3', 'C3 Aircross', 'C4', 'C5 Aircross', 'C5 X', 'Berlingo', 'SpaceTourer', 'Jumpy', 'Jumper'],
  Dacia: ['Sandero', 'Duster', 'Jogger', 'Spring', 'Bigster'],
  Volkswagen: ['Polo', 'Golf', 'T-Roc', 'Tiguan', 'Touran', 'ID.3', 'ID.4', 'Passat', 'Caddy', 'Transporter', 'California', 'Crafter', 'Grand California'],
  Toyota: ['Yaris', 'Yaris Cross', 'Corolla', 'C-HR', 'RAV4', 'Proace', 'Proace City', 'Proace Max'],
  Tesla: ['Model 3', 'Model Y', 'Model S', 'Model X'],
  BMW: ['Série 1', 'Série 3', 'Série 5', 'X1', 'X3', 'X5', 'i4', 'iX'],
  'Mercedes-Benz': ['Classe A', 'Classe C', 'Classe E', 'GLA', 'GLC', 'EQA', 'Vito', 'Classe V', 'Sprinter'],
  Audi: ['A1', 'A3', 'A4', 'A6', 'Q2', 'Q3', 'Q5', 'Q4 e-tron'],
  Ford: ['Fiesta', 'Puma', 'Kuga', 'Focus', 'Mustang Mach-E', 'Transit Custom', 'Transit (grand volume)'],
  Fiat: ['500', 'Panda', 'Tipo', '600', 'Doblò', 'Scudo', 'Ducato'],
  Opel: ['Corsa', 'Mokka', 'Astra', 'Grandland', 'Combo', 'Vivaro', 'Movano'],
  Nissan: ['Micra', 'Juke', 'Qashqai', 'X-Trail', 'Leaf', 'Primastar', 'Interstar', 'NV400'],
  Kia: ['Picanto', 'Rio', 'Ceed', 'Niro', 'Sportage', 'EV6', 'Sorento'],
  Hyundai: ['i10', 'i20', 'Kona', 'Tucson', 'Ioniq 5', 'Santa Fe'],
  Skoda: ['Fabia', 'Octavia', 'Kamiq', 'Karoq', 'Kodiaq', 'Enyaq'],
  Seat: ['Ibiza', 'Arona', 'Leon', 'Ateca'],
  Cupra: ['Born', 'Formentor', 'Leon'],
  MG: ['MG3', 'MG4', 'ZS', 'HS'],
  Suzuki: ['Swift', 'Vitara', 'S-Cross', 'Jimny'],
  Volvo: ['XC40', 'XC60', 'XC90', 'EX30'],
  Mini: ['Cooper', 'Countryman'],
  'DS': ['DS 3', 'DS 4', 'DS 7'],
  Jeep: ['Avenger', 'Renegade', 'Compass'],
  Iveco: ['Daily'],
  MAN: ['TGE'],
  BYD: ['Dolphin', 'Atto 3', 'Seal'],
}

export const MARQUES = Object.keys(MODELES).sort((a, b) => a.localeCompare(b, 'fr'))
export const modeles = (marque: string) => MODELES[marque] ?? []

export interface Vehicule { marque: string; modele: string; remorque: boolean; classeForcee?: Classe }

export function classeDe(v: Vehicule): Classe {
  if (v.classeForcee) return v.classeForcee
  const haut = (HAUTS[v.marque] ?? []).includes(v.modele)
  if (haut || v.remorque) return 2
  return 1
}
