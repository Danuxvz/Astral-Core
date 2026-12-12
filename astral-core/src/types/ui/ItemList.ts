export interface ItemCardProps<T> {
  item: T
  selected: boolean
  onClick: () => void
}