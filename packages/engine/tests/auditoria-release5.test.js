/**
 * Auditoría de seguridad (quinta pasada) — invariante GLOBAL de data que evita un crash de
 * `rollContainerResult`.
 *
 * En systems/containers.js, por cada slot: `pool = containerPool.filter(i => i.categoria === cat)`
 * y luego `pick = rollItem(pool)` → `pick.valorBase`, y `rarity = rarities.find(r => r.id === cat)`
 * → `rarity.mult`. Si un contenedor declara en `categorias` una categoría SIN ítems en su pool,
 * `rollItem([])` devuelve `undefined` y el escarbado tira `TypeError` (botón muerto por bug, justo
 * lo que CLAUDE.md prohíbe); si la categoría no es una rareza válida, `rarity.mult` tira igual.
 *
 * ronda11/ronda20b ya chequean esto pero SOLO para los contenedores que esas rondas agregaron. Este
 * test lo eleva a invariante de TODOS los contenedores (incluye el pool procedural, que reusa el de
 * `vertederoBigBang` vía `poolContainerId`), para que un contenedor/edición futura que declare una
 * categoría sin ítems falle acá en milisegundos y no en un escarbado en runtime.
 */
import { describe, it, expect } from 'vitest';
import containers from '../../../apps/game/src/data/containers.json';
import items from '../../../apps/game/src/data/items.json';

const rarityIds = new Set(items.rarities.map((r) => r.id));

describe('Integridad de data: pools de contenedor vs. categorías declaradas', () => {
  it('cada categoría declarada por un contenedor es una rareza válida (evita rarity.mult sobre undefined)', () => {
    for (const container of containers) {
      for (const categoria of container.categorias) {
        expect(rarityIds.has(categoria), `${container.id} declara la categoría inexistente "${categoria}"`).toBe(
          true
        );
      }
    }
  });

  it('cada categoría declarada tiene al menos un ítem en el pool del contenedor (evita rollItem([]) → undefined)', () => {
    for (const container of containers) {
      const pool = items.containers[container.poolContainerId || container.id];
      expect(Array.isArray(pool), `${container.id} no tiene pool de ítems en items.json`).toBe(true);
      for (const categoria of container.categorias) {
        const hasItem = pool.some((item) => item.categoria === categoria);
        expect(hasItem, `${container.id}: la categoría "${categoria}" no tiene ningún ítem en su pool`).toBe(true);
      }
    }
  });

  it('todo ítem de todo pool declara una categoría de rareza válida', () => {
    for (const [containerId, pool] of Object.entries(items.containers)) {
      for (const item of pool) {
        expect(rarityIds.has(item.categoria), `${containerId}/${item.id} tiene categoría inválida "${item.categoria}"`).toBe(
          true
        );
      }
    }
  });
});
