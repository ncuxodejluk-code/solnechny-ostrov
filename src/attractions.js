import { createCoasters, createWheel, createCarousel } from "./rides.js";
import { createPlaza, createKiosks, createTents, createEntranceAndDock } from "./facilities.js";
import { createNature } from "./nature.js";
import { createKids } from "./kids.js";
import { createLanterns } from "./lanterns.js";
import { createAdults } from "./adults.js";

/**
 * Собирает весь парк: аттракционы, площадь, киоски, шатры, вход, пирс и природу.
 * Возвращает единый обработчик анимации.
 */
export function createPark(scene, environment) {
  const obstacles = [];
  const corridors = [];
  const updaters = [];

  const plaza = createPlaza(scene, obstacles);
  updaters.push((dt, time) => plaza.update(time));

  const coasters = createCoasters(scene, environment);
  updaters.push((dt, time) => coasters.update(dt));
  corridors.push(...coasters.corridor);
  // зона станции и поезда
  obstacles.push({ x: -3.45, z: -1.1, r: 2.35 });
  obstacles.push({ x: -0.9, z: -1.1, r: 2.45 });
  obstacles.push({ x: 2.15, z: -1.1, r: 2.15 });

  const wheel = createWheel(scene);
  updaters.push((dt, time) => wheel.update(time));
  obstacles.push({ x: wheel.center.x, z: wheel.center.z, r: 6.55 });

  const carousel = createCarousel(scene);
  updaters.push((dt, time) => carousel.update(time));
  obstacles.push({ x: carousel.center.x, z: carousel.center.z, r: 4.7 });

  const kiosks = createKiosks(scene, obstacles);
  updaters.push((dt, time) => kiosks.update(time));

  const tents = createTents(scene, obstacles);
  updaters.push((dt, time) => tents.update(time));

  const entrance = createEntranceAndDock(scene, obstacles, corridors);
  updaters.push((dt, time) => entrance.update(time));

  const nature = createNature(scene, environment, obstacles, corridors);
  updaters.push((dt, time) => nature.update(dt, time));

  const kids = createKids(scene, environment);
  updaters.push((dt, time) => kids.update(dt));

  const adults = createAdults(scene, environment, kids.graph);
  updaters.push((dt, time) => adults.update(dt));

  const lanterns = createLanterns(scene, environment);
  updaters.push((dt, time) => lanterns.update(time, dt));

  function setPopulationMode(mode, immediate = false) {
    kids.setMode(mode, { immediate });
    adults.setMode(mode, { immediate });
  }
  setPopulationMode("day", true);

  return {
    obstacles,
    corridors,
    coasters,
    counts: { ...nature.counts, lanterns: lanterns.counts, people: { kids: kids.count, adults: adults.count } },
    debug: { plaza, coaster: coasters, coasters, wheel, carousel, kiosks, tents, entrance, nature, kids, adults, lanterns },
    setPopulationMode,
    update(dt, time) {
      for (const update of updaters) update(dt, time);
    }
  };
}
