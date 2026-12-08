import test from 'node:test';
import assert from 'node:assert/strict';
import { groupServicesByLaundryId } from '../src/services.js';

test('groups active services by laundry ID regardless of numeric/string database types', () => {
  const services = [
    { id_laundry: '12', id_layanan: 1, nama_layanan: 'Cuci karpet' },
    { id_laundry: 12, id_layanan: 2, nama_layanan: 'Cuci mukena' },
    { id_laundry: 18, id_layanan: 3, nama_layanan: 'Cuci gorden' },
  ];
  const grouped = groupServicesByLaundryId([12, 18, 30], services);

  assert.deepEqual(grouped.get('12').map((service) => service.id_layanan), [1, 2]);
  assert.deepEqual(grouped.get('18').map((service) => service.id_layanan), [3]);
  assert.deepEqual(grouped.get('30'), []);
});
