import { createContext, useContext } from 'react';
import type { ChatMode } from '../../server/prompts';
import type { Ref } from './api';

/** What the coach can see of the screen. */
export interface Screen {
  ref?: Ref;
  mode: ChatMode | 'off';
  exerciseId?: string;
  note?: string;
}
export const ScreenContext = createContext<{ screen: Screen; setScreen: (s: Screen) => void }>({ screen: { mode: 'coach' }, setScreen: () => {} });
export const useScreen = () => useContext(ScreenContext);
