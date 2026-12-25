import { useCharacterStore } from "./CharacterStore"
import { getCharacterSlotStats } from "./CharacterSlotStats"

export function useCharacterSlotStats() {
  const data = useCharacterStore((state) => state.data)
  return data ? getCharacterSlotStats(data) : null
}
