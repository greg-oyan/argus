import { create } from "zustand";

export type TourStep = "1" | "2" | "armed" | "3" | "done";

interface TourState {
  step: TourStep;
  setStep: (step: TourStep) => void;
}

export const useTourStore = create<TourState>((set) => ({
  step: "done",
  setStep: (step) => set({ step }),
}));
