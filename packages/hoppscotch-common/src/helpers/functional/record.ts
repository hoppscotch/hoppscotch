/**
 * Converts an array of key value tuples into a record.
 * Duplicate keys keep only the last occurrence.
 * Use tupleWithSameKeysToRecord when every occurrence must be kept.
 * Keys are defined as own properties so names inherited from
 * Object.prototype such as toString stay usable as plain data.
 * A key named __proto__ is stored instead of changing the prototype.
 * @param tuples Array of tuples holding a key and a value
 * @returns A record with the value belonging to the last occurrence of each key
 */
export const tupleToRecord = <
  KeyType extends string | number | symbol,
  ValueType,
>(
  tuples: [KeyType, ValueType][]
): Record<KeyType, ValueType> => {
  const out = {} as Record<KeyType, ValueType>

  for (const [key, value] of tuples) {
    Object.defineProperty(out, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    })
  }

  return out
}

/**
 * Converts an array of key value tuples into a record of value lists.
 * Every occurrence of a duplicate key is kept in order.
 * Use tupleToRecord when only the last occurrence should be kept.
 * Own property checks keep inherited names such as toString and
 * constructor usable as plain data instead of throwing on push.
 * @param tuples Array of tuples holding a key and a value
 * @returns A record with values being arrays for each key occurrence
 */
export const tupleWithSameKeysToRecord = <
  KeyType extends string | number | symbol,
  ValueType,
>(
  tuples: [KeyType, ValueType][]
): Record<KeyType, ValueType[]> => {
  const out = {} as Record<KeyType, ValueType[]>

  for (const [key, value] of tuples) {
    if (!Object.prototype.hasOwnProperty.call(out, key)) {
      Object.defineProperty(out, key, {
        value: [value],
        enumerable: true,
        writable: true,
        configurable: true,
      })
    } else {
      out[key].push(value)
    }
  }

  return out
}
