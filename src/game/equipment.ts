import type { Ability } from '../sim/types';

/** What each piece of vehicle equipment is called and what it does when the player picks it. */
export interface EquipmentInfo {
  icon: string;
  label: string;
  /** the ability the crew performs with it (nearest valid target); `deploy` = lay a hose and fight the fire */
  ability?: Ability | 'deploy';
  tip: string;
}

export const EQUIPMENT: Record<string, EquipmentInfo> = {
  fire_hose: { icon: '🧯', label: 'Slangen', ability: 'deploy', tip: 'Bemanning stapt uit, rolt de slang uit en blust de dichtstbijzijnde brand' },
  breathing_apparatus: { icon: '😷', label: 'Adembescherming', ability: 'rescue', tip: 'Bemanning redt het dichtstbijzijnde slachtoffer uit rook of puin' },
  rescue_tools: { icon: '🔧', label: 'Hydraulisch gereedschap', ability: 'rescue', tip: 'Bemanning bevrijdt het dichtstbijzijnde bekneld slachtoffer' },
  medical_kit: { icon: '🩺', label: 'Medische kit', ability: 'treat', tip: 'Bemanning behandelt het dichtstbijzijnde slachtoffer' },
  stretcher: { icon: '🛏', label: 'Brancard', ability: 'carry', tip: 'Bemanning draagt een behandeld slachtoffer naar het voertuig' },
  handcuffs: { icon: '⛓', label: 'Handboeien', ability: 'arrest', tip: 'Bemanning houdt de dichtstbijzijnde verdachte aan' },
  barrier_tape: { icon: '🚧', label: 'Afzetlint', ability: 'secure', tip: 'Bemanning zet de plaats delict af' },
  tow_gear: { icon: '🪝', label: 'Sleepgerei', ability: 'clear', tip: 'Bemanning ruimt het obstakel of wrak op de weg' },
  bomb_robot: { icon: '🤖', label: 'Ontmijnrobot', ability: 'defuse', tip: 'Bemanning zet de robot in en ontmijnt het verdachte object' },
  body_bag: { icon: '⚰', label: 'Lijkzak', ability: 'collect', tip: 'Bemanning neemt een overledene mee' },
  aerial_ladder: { icon: '🪜', label: 'Hoogwerker', tip: 'Maakt redden en blussen op grote hoogte mogelijk (werkt automatisch bij hoogbouw)' },
  advanced_life_support: { icon: '❤️‍🩹', label: 'Spoedzorg (ALS)', tip: 'Verhoogt de overlevingskans van ernstig gewonden bij het behandelen' },
  crane: { icon: '🏗', label: 'Kraan', tip: 'Tilt zware obstakels van de weg' },
  radio: { icon: '📻', label: 'Radio', tip: 'Houdt contact met de meldkamer' },
  riot_shields: { icon: '🛡', label: 'Schilden', tip: 'Beschermt de ME bij het aanhouden van gewapende verdachten' },
  barriers: { icon: '🚧', label: 'Hekken', tip: 'Zet de menigte af' },
  tools: { icon: '🛠', label: 'Gereedschap', tip: 'Algemeen gereedschap' },
};

export const equipmentInfo = (id: string): EquipmentInfo => EQUIPMENT[id] ?? { icon: '▫', label: id.replace(/_/g, ' '), tip: '' };
