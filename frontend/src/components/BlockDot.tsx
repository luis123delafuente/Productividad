import { useCategories } from "../hooks/useCategories";
import { blockStyle } from "../lib/blockStyle";

/** La marca de color de un bloque. Siempre acompaña a un nombre: el color solo no informa. */
export function BlockDot({ categoryId }: { categoryId: number | null | undefined }) {
  const { data: categories } = useCategories();
  return <span className="block-dot" style={blockStyle(categories?.find((c) => c.id === categoryId)?.color)} aria-hidden />;
}
