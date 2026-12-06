export function* orderedValues<T extends string | number | null>(
	parentId: string,
	values: readonly T[] | undefined,
) {
	for (const [ordinalIndex, value] of (values ?? []).entries())
		yield {
			rowId: `${parentId}/${ordinalIndex}`,
			parentId,
			ordinalIndex,
			value,
		};
}
