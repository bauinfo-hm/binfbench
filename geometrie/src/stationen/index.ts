import type { IStation } from '../station.ts';
import { bewegen } from './bewegen.ts';
import { darstellungen } from './darstellungen.ts';
import { exemplare } from './exemplare.ts';
import { freiform } from './freiform.ts';
import { kette } from './kette.ts';
import { kurven } from './kurven.ts';
import { netzStation } from './netz.ts';
import { rundung } from './rundung.ts';
import { schnitt } from './schnitt.ts';
import { treppe } from './treppe.ts';
import { verbinden } from './verbinden.ts';
import { wand } from './wand.ts';
import { werkstatt } from './werkstatt.ts';
import { ziehen } from './ziehen.ts';

const alle = [netzStation, rundung, kurven, freiform, ziehen, verbinden, schnitt, bewegen, kette, exemplare, wand, treppe, darstellungen, werkstatt] as unknown as IStation[];
export const STATIONEN = new Map(alle.map(s => [s.id, s]));
export const WERTE = new Map(alle.map(s => [s.id, Object.keys(s.werte)]));
