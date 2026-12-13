import lattice from './lattice-scaffold.svg?raw';
import lobule from './liver-lobule.svg?raw';
import vascular from './vascular-channels.svg?raw';
import faulty from './faulty-design.svg?raw';

export interface Sample {
  id: string;
  file: string;
  title: string;
  blurb: string;
  svg: string;
}

export const SAMPLES: Sample[] = [
  { id: 'lattice', file: 'lattice-scaffold.svg', title: 'Lattice scaffold', blurb: '0°/90° meander strands on two layers', svg: lattice },
  { id: 'lobule', file: 'liver-lobule.svg', title: 'Liver lobule', blurb: 'Filled region with vein and pores', svg: lobule },
  { id: 'vascular', file: 'vascular-channels.svg', title: 'Vascular slab', blurb: 'Channels too narrow, walls too thin', svg: vascular },
  { id: 'faulty', file: 'faulty-design.svg', title: 'Faulty file', blurb: 'Triggers most of the rules', svg: faulty },
];
