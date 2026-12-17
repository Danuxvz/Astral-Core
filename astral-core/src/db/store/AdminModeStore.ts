import { create } from "zustand"

const STORAGE_KEY = "astral_admin_mode"

function readInitial(): boolean {
  return localStorage.getItem(STORAGE_KEY) === "1"
}

interface AdminModeStore {
  adminMode: boolean
  toggle: () => void
  set: (v: boolean) => void
}

export const useAdminModeStore = create<AdminModeStore>((set, get) => ({
  adminMode: readInitial(),
  toggle: () => {
    const next = !get().adminMode
    localStorage.setItem(STORAGE_KEY, next ? "1" : "0")
    set({ adminMode: next })
  },
  set: (v) => {
    localStorage.setItem(STORAGE_KEY, v ? "1" : "0")
    set({ adminMode: v })
  },
}))