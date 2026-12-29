import { clamp01, smoothstep } from "@demos/core";
import * as THREE from "three";
import { QUALITY } from "../../content/settings.ts";
import type { Game } from "../../game/game.ts";
import type { Place } from "../../game/place.ts";
import { skyShell } from "../../render/air.ts";
import { Weather } from "../../render/fx/weather.ts";
import { cloudDeck, cloudUniforms, scanUniforms, Terrain } from "../../render/terrain.ts";
import { heatmap, MAP_H, MAP_W } from "../../world/scan.ts";
import { tangents } from "../../world/vec.ts";
import type { Stage } from "../stage.ts";
import { Field } from "./field.ts";
import { Growths } from "./growth.ts";
import { Heavens } from "./heavens.ts";
import { Fauna } from "../actors/fauna.ts";

const drift = new THREE.Vector3();
const east = new THREE.Vector3();
const eye = new THREE.Vector3();

/** The place the player is in: sky, ground, air, weather, plants, rocks and the scan laid over them. */
export class WorldView {
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly heavens: Heavens;
  private readonly shell = skyShell();
  private place: Place | null = null;
  private terrain: Terrain | null = null;
  private growths: Growths | null = null;
  private fauna: Fauna | null = null;
  private field: Field | null = null;
  private clouds: ReturnType<typeof cloudDeck> | null = null;
  private weather: Weather | null = null;
  /** The scanner's findings as a picture, shared with the globe in the lab. */
  readonly map: THREE.DataTexture;
  private mapped = -1;
  private spent: ReadonlySet<string> = new Set();
  private spentAt = -1;
  private forageAt = -1;
  private detail = "";
  /** True once the ground under the player is as fine as it is going to get. */
  settled = false;

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.heavens = new Heavens(game, stage);
    this.shell.visible = false;
    stage.scene.add(this.shell);
    this.map = new THREE.DataTexture(new Uint8Array(MAP_W * MAP_H * 4), MAP_W, MAP_H, THREE.RGBAFormat);
    this.map.wrapS = THREE.RepeatWrapping;
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    scanUniforms.uScanMap.value = this.map;
  }

  private enter(): void {
    const { place, settings } = this.game;
    this.leave();
    this.place = place;
    this.detail = settings.quality;
    this.settled = false;
    const { scene, lib } = this.stage;
    const q = QUALITY[this.stage.quality];
    const { planet, biome } = place;
    this.shell.visible = planet !== null;
    if (planet && biome) {
      this.shell.scale.setScalar(planet.radius + biome.air.scale * 7);
      this.terrain = new Terrain(planet, lib, q.split * this.stage.adaptiveFarScale);
      place.grove!.density = q.scatter;
      place.grove!.clear();
      this.growths = new Growths(place, this.stage);
      // Wildlife still attacks on Mobile and Low, so the animals stay drawn. Lite presets switch to the cheaper mesh sooner.
      this.fauna = new Fauna(place, this.stage, this.game.sys.fauna.list, q.postLite ? 22 : 52);
      scene.add(this.terrain.group, this.growths.group, this.fauna.group);
      cloudUniforms.uCloud.value.set(biome.clouds?.cover ?? 0, biome.clouds?.height ?? 3000, 0, 0);
      if (biome.clouds) {
        cloudUniforms.uCloudColor.value.set(biome.clouds.color);
        this.clouds = cloudDeck(lib, planet.radius, biome, q.postLite);
        scene.add(this.clouds);
      }
    }
    if (place.rocks.length) {
      this.field = new Field(place, this.stage);
      scene.add(this.field.group);
    }
    this.weather = new Weather(planet ? biome : null, q.particles);
    scene.add(this.weather.points);
    this.mapped = -1;
    this.forageAt = -1;
    this.stage.enter(this.game);
  }

  private leave(): void {
    for (const v of [this.terrain, this.growths, this.fauna, this.field]) {
      if (!v) continue;
      this.stage.scene.remove(v.group);
      v.dispose();
    }
    if (this.clouds) {
      this.stage.scene.remove(this.clouds);
      this.clouds.geometry.dispose();
      this.clouds.material.dispose();
    }
    if (this.weather) {
      this.stage.scene.remove(this.weather.points);
      this.weather.dispose();
    }
    this.terrain = this.growths = this.fauna = this.field = this.clouds = this.weather = null;
  }

  /** `ms` is the time that may go on new ground. */
  update(dt: number, ms: number): void {
    const { game, stage } = this;
    if (game.place !== this.place || game.settings.quality !== this.detail) this.enter();
    const { place, sys, state } = game;
    const cam = stage.camera.position;
    this.heavens.update();
    if (this.terrain && place.planet) {
      this.terrain.split = QUALITY[this.stage.quality].split * this.stage.adaptiveFarScale;
      this.terrain.update(cam, ms);
      const altitude = cam.length() - place.planet.radius;
      if (this.forageAt !== sys.forage.version) {
        this.forageAt = sys.forage.version;
        this.growths!.gone = sys.forage.depleted();
        this.growths!.invalidate();
      }
      const grown = this.growths!.update(cam, altitude, ms * 0.6);
      this.fauna?.update(dt, state.played, cam, sys.fauna.active);
      this.settled = this.terrain.settled && grown;
    } else this.settled = true;
    if (this.field) {
      if (this.spentAt !== sys.veins.version) {
        this.spentAt = sys.veins.version;
        const left = new Set(sys.veins.list.filter((v) => v.left > 0).map((v) => v.id));
        this.spent = new Set(place.rocks.filter((r) => !left.has(r.id)).map((r) => r.id));
      }
      this.field.update(state.time, cam, this.spent);
    }
    this.air(dt);
    this.scan(dt);
  }

  /** Once the camera and the sun are where this frame wants them. */
  cull(): void {
    this.growths?.cull();
  }

  private air(dt: number): void {
    const { game, stage } = this;
    const { place, state, sys, crew } = game;
    if (!this.weather) return;
    const cam = stage.camera.position;
    if (place.planet && place.biome) {
      const h = place.altitude(cam);
      const l = cam.length();
      const t = tangents({ x: cam.x / l, y: cam.y / l, z: cam.z / l });
      east.set(t.east.x, t.east.y, t.east.z);
      const inside = crew.mode === "walk";
      this.weather.near = crew.mode === "seat" ? 7 : 0.4;
      const level = inside ? 0 : 1 - smoothstep(250, 1400, h);
      this.weather.update(dt, state.played, cam, game.up, east, sys.flight.wind.length(), level, 0.12 + stage.day * 0.75, stage.pixels);
      return;
    }
    this.weather.near = 9;
    // Under way there is nothing to fly past, so the dust streams along the track instead.
    if (sys.transit.moving) drift.addScaledVector(game.ship.forward, dt * (20 + game.ship.burn * 60));
    eye.copy(cam).add(drift);
    this.weather.update(dt, state.played, eye, game.up, east, 0, crew.mode === "walk" ? 0 : clamp01(1.2 - game.ship.vel.length() / 700), 0.8, stage.pixels);
  }

  private scan(dt: number): void {
    const { scanner } = this.game.sys;
    const { planet } = this.game.place;
    if (planet && this.mapped !== scanner.version) {
      this.mapped = scanner.version;
      (this.map.image.data as Uint8Array).set(heatmap(planet, scanner.known));
      this.map.needsUpdate = true;
    }
    scanUniforms.uScanOn.value = planet ? scanner.overlay : 0;
    if (!planet) return;
    const whole = planet.radius * Math.PI * 1.05;
    if (scanner.sweep !== null) {
      scanUniforms.uScanAt.value.copy(this.game.ship.pos).normalize();
      scanUniforms.uScanReach.value = Math.max(400, scanner.sweep ** 1.7 * whole);
    } else scanUniforms.uScanReach.value = Math.min(whole, scanUniforms.uScanReach.value + whole * dt);
  }

  get chunks(): number {
    return this.terrain?.count ?? 0;
  }

  dispose(): void {
    this.leave();
    this.heavens.dispose();
    this.shell.geometry.dispose();
    this.shell.material.dispose();
    this.map.dispose();
    scanUniforms.uScanMap.value = null;
  }
}
