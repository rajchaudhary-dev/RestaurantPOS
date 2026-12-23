export interface ComboComponentSnapshot {
  itemId: string;
  name: string;
  variantName: string | null;
  quantity: number;
}

export interface RoutableOrderLine {
  orderLineId: string;
  itemId: string | null;
  comboId: string | null;
  nameSnapshot: string;
  variantNameSnapshot: string | null;
  modifiersSnapshot: unknown[];
  comboComponentsSnapshot: ComboComponentSnapshot[];
  quantity: number;
  notes: string;
}

export interface RoutedKotLine {
  stationId: string;
  orderLineId: string;
  nameSnapshot: string;
  variantNameSnapshot: string | null;
  modifiersSnapshot: unknown[];
  quantity: number;
  notes: string;
}

/**
 * Routes an order line to one or more kitchen stations.
 * Regular items map to their assigned station or fall back to the outlet's default station.
 * Combos split into their snapshotted components, each routed to its own station.
 */
export function routeOrderLineToStations(
  line: RoutableOrderLine,
  stations: {
    defaultStationId: string;
    itemToStationId: ReadonlyMap<string, string>;
  }
): RoutedKotLine[] {
  if (line.comboId && line.comboComponentsSnapshot.length > 0) {
    return line.comboComponentsSnapshot.map((comp) => ({
      stationId:
        stations.itemToStationId.get(comp.itemId) ?? stations.defaultStationId,
      orderLineId: line.orderLineId,
      nameSnapshot: `${comp.name} (${line.nameSnapshot})`,
      variantNameSnapshot: comp.variantName,
      modifiersSnapshot: [],
      quantity: comp.quantity * line.quantity,
      notes: line.notes,
    }));
  }

  const stationId =
    (line.itemId ? stations.itemToStationId.get(line.itemId) : undefined) ??
    stations.defaultStationId;

  return [
    {
      stationId,
      orderLineId: line.orderLineId,
      nameSnapshot: line.nameSnapshot,
      variantNameSnapshot: line.variantNameSnapshot,
      modifiersSnapshot: line.modifiersSnapshot,
      quantity: line.quantity,
      notes: line.notes,
    },
  ];
}
