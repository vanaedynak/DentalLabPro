/** All technicians of an order (main first), falling back to the single `technician`. */
export function orderTechnicians(o: any): Array<{ id: string; name: string }> {
  const list: any[] = Array.isArray(o?.technicians) && o.technicians.length ? o.technicians : o?.technician ? [o.technician] : [];
  return list
    .filter((t) => t?.id)
    .map((t) => ({ id: t.id, name: t.user?.fullName || 'Технік' }));
}

export function orderTechnicianNames(o: any): string {
  return orderTechnicians(o)
    .map((t) => t.name)
    .join(', ');
}
