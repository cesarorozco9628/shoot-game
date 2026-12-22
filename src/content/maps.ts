// Las arenas: cobertura, botiquín y tema visual. Todas comparten el círculo de 26 m,
// las puertas y las salidas; la cobertura es simétrica para que el duelo sea justo.
// pillars: cilindros {x, z, r, top}; walls: cajas {x, z, w, d, top?} alineadas con los ejes.
export interface Pillar { x: number; z: number; r: number; top: number }
export interface Wall { x: number; z: number; w: number; d: number; top?: number }
export type MapId = 'coliseo' | 'jardin' | 'cantera';
export interface ArenaMap { id: MapId; name: string; theme: string; kit: { x: number; z: number }; pillars: Pillar[]; walls: Wall[] }

export const Maps = (() => {
  const four = <T>(list: [number, number][], make: (x: number, z: number) => T): T[] => list.flatMap(([x, z]) => ([[x, z], [-x, z], [x, -z], [-x, -z]] as [number, number][])
    .filter(([a, b], i, all) => all.findIndex(([c, d]) => c === a && d === b) === i).map(([a, b]) => make(a, b)));

  const MAPS: Record<MapId, ArenaMap> = {
    coliseo: {
      id: 'coliseo', name: 'Coliseo', theme: 'coliseo', kit: { x: 0, z: 0 },
      pillars: [
        ...four([[6, 6]], (x, z) => ({ x, z, r: 1.1, top: 6.2 })),
        ...four([[14, 13]], (x, z) => ({ x, z, r: 1.4, top: 7.7 })),
      ],
      walls: [
        { x: 0, z: -11, w: 7, d: 1.2 }, { x: 0, z: 11, w: 7, d: 1.2 },
        { x: -13, z: 0, w: 1.2, d: 7 }, { x: 13, z: 0, w: 1.2, d: 7 },
      ],
    },
    jardin: {
      id: 'jardin', name: 'Jardín del emperador', theme: 'jardin', kit: { x: 4.2, z: 0 },
      pillars: [
        { x: 0, z: 0, r: 1.5, top: 1.2 },                               // fuente baja: se ve por encima
        ...four([[6, 6]], (x, z) => ({ x, z, r: 0.9, top: 2.8 })),       // cipreses recortados
        ...four([[3.5, 15]], (x, z) => ({ x, z, r: 0.8, top: 2.8 })),
      ],
      walls: [                                                          // setos
        ...four([[0, 11]], (x, z) => ({ x, z, w: 6, d: 1, top: 2.4 })),
        ...four([[13, 0]], (x, z) => ({ x, z, w: 1, d: 6, top: 2.4 })),
        ...four([[16, 9]], (x, z) => ({ x, z, w: 1, d: 5, top: 2.4 })),
        ...four([[11, 15.5]], (x, z) => ({ x, z, w: 5, d: 1, top: 2.4 })),
      ],
    },
    cantera: {
      id: 'cantera', name: 'Cantera', theme: 'cantera', kit: { x: 0, z: 0 },
      pillars: [
        ...four([[10, 10]], (x, z) => ({ x, z, r: 2.2, top: 3.6 })),
        ...four([[18, 0]], (x, z) => ({ x, z, r: 2.4, top: 4 })),
        ...four([[6, 15]], (x, z) => ({ x, z, r: 1.6, top: 3 })),
        ...four([[15.5, 13]], (x, z) => ({ x, z, r: 1.4, top: 2.8 })),
      ],
      walls: [
        ...four([[0, 6]], (x, z) => ({ x, z, w: 4, d: 1.6, top: 1.9 })),
      ],
    },
  };

  const LIST = Object.keys(MAPS) as MapId[];
  const isMap = (id: unknown): id is MapId => LIST.includes(id as MapId);
  const get = (id: unknown) => MAPS[isMap(id) ? id : 'coliseo'];
  // choice: un id o 'azar'; random: función que da [0, 1).
  const resolve = (choice: unknown, random = Math.random): MapId => choice === 'azar' ? LIST[Math.floor(random() * LIST.length) % LIST.length] : get(choice).id;
  return { LIST, get, resolve };
})();
