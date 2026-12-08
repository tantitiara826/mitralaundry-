export function groupServicesByLaundryId(laundryIds, services) {
  const grouped = new Map(laundryIds.map((id) => [String(id), []]));
  for (const service of services) {
    grouped.get(String(service.id_laundry))?.push(service);
  }
  return grouped;
}
