// The scene kit: one component per scene of catalogue.json (same names). A new scene: write its component, add it
// here and describe its shots, dials, things and movers in catalogue.json (threed/check.py reads them from there).
import type React from 'react';
import {AshCity} from './AshCity';
import {BeachTown} from './BeachTown';
import {CityStreet} from './CityStreet';
import {Earth} from './Earth';
import {MountainTrail} from './MountainTrail';
import {Sky} from './Sky';
import type {SceneProps} from './types';

export const SCENES: Record<string, React.FC<SceneProps>> = {
  'beach-town': BeachTown,
  'city-street': CityStreet,
  'mountain-trail': MountainTrail,
  'ash-city': AshCity,
  sky: Sky,
  earth: Earth,
};
