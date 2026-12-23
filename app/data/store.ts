// lib/store.ts
import { create } from 'zustand';

interface Store {
  appData: object;
  setAppData: (value: object) => void;
}

export const useGlobalStore = create<Store>((set) => ({
  appData: {},
  setAppData: (value) => set({ appData: value }),
}));