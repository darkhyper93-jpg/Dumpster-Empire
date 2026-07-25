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
import { freshState, ROBOTS_MAX_SAFETY, TREE_LEVEL_MAX_SAFETY } from '../src/state.js';
import { validateSave, serializeState, deserializeState } from '../src/save.js';
import { ensureFleet } from '../src/systems/automation.js';
import containers from '../../../apps/game/src/data/containers.json';
import items from '../../../apps/game/src/data/items.json';
import upgrades from '../../../apps/game/src/data/upgrades.json';
import automations from '../../../apps/game/src/data/automations.json';
import prestigeTree from '../../../apps/game/src/data/prestigeTree.json';
import deedsTree from '../../../apps/game/src/data/deedsTree.json';

const rarityIds = new Set(items.rarities.map((r) => r.id));
const dataReal = { upgrades, automations, prestigeTree, deedsTree };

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

/**
 * Composición validación → runtime → re-save (anti-brick de la flota).
 *
 * `getFleetSize` clampea a ROBOTS_MAX_SAFETY (economy.js) y `isValidRobots` rechaza un array
 * `> ROBOTS_MAX_SAFETY` (save.js) — ambos ya testeados por separado. Lo que NO estaba pinado es la
 * COMPOSICIÓN en el caso frontera: un `flotaFundadora` de EXACTAMENTE `TREE_LEVEL_MAX_SAFETY`
 * PASA la validación del save (a diferencia de 1e9, que se rechaza), así que si alguien quitara el
 * clamp de `getFleetSize` "porque el nivel ya está validado", `ensureFleet` crecería `state.robots`
 * más allá del techo y el PRÓXIMO save se rechazaría entero: brick de recarga con partida borrada,
 * sin que la validación de entrada lo atajara. Este test fija ese invariante de punta a punta.
 */
describe('Anti-brick de flota: nivel al tope de validación no rompe el round-trip', () => {
  it('flotaFundadora = TREE_LEVEL_MAX_SAFETY pasa el save, y ensureFleet no supera ROBOTS_MAX_SAFETY', () => {
    const state = freshState();
    state.deedsTreeLevels = { flotaFundadora: TREE_LEVEL_MAX_SAFETY };
    // Precondición: ese nivel EFECTIVAMENTE pasa la validación (es el caso peligroso, no uno que
    // el save ya rechaza).
    expect(validateSave({ ...state }).valid).toBe(true);

    ensureFleet(state, dataReal);
    expect(state.robots.length).toBeLessThanOrEqual(ROBOTS_MAX_SAFETY);

    // El estado ya expandido por ensureFleet se re-serializa y se vuelve a validar SIN ser
    // rechazado: recargar tras un tick con ese nivel no puede bricktear la partida.
    const round = deserializeState(serializeState(state));
    expect(round.ok).toBe(true);
  });
});
