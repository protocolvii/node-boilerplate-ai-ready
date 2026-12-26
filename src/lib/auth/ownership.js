export function canRead(visible, owners) {
  const ids = new Set(visible);
  return owners.some(id => ids.has(id));
}
export function canWrite(managed, owners) {
  const ids = new Set(managed);
  return owners.length > 0 && owners.every(id => ids.has(id));
}
