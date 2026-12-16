import React from 'react';
import * as JSXRuntime from 'react/jsx-runtime';
import {Presence, type PresenceProps} from '../hologram/presence';

export type HolographicCoreProps = PresenceProps;

export const HolographicCore: React.FC<HolographicCoreProps> = (props) => {
  return Presence(props, React, JSXRuntime);
};
