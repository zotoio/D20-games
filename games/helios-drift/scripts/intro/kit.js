/**
 * The film crew. Runs in the page, beside the test hooks: it steps the game one fixed frame at a time, moves the camera
 * between steps, and adds several pictures of every frame together so that what moves is blurred as a film camera would.
 * Nothing here changes the game's own code. What it wraps is listed under "Stagecraft".
 */
(() => {
  const h = window.__GAME_TEST_HOOKS__;
  const { app } = h;
  const { stage } = app;
  const V = stage.camera.position.constructor;
  const Q = stage.camera.quaternion.constructor;
  const M = stage.camera.matrixWorld.constructor;
  const Y = new V(0, 1, 0);
  const m = new M();
  const v3 = (x = 0, y = 0, z = 0) => new V(x, y, z);

  // ---- Curves ---------------------------------------------------------------

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => {
    const k = clamp(t);
    return k * k * (3 - 2 * k);
  };
  const smoother = (t) => {
    const k = clamp(t);
    return k * k * k * (k * (k * 6 - 15) + 10);
  };
  const ramp = (a, b, t) => smooth((t - a) / (b - a));
  /**
   * A smooth curve through keys of [time, value] or [time, x, y, z]. It passes through every key, never overshoots a
   * level stretch, and keeps moving at its ends at the speed of the nearest stretch, so a shot starts and stops in motion.
   */
  const curve = (keys) => {
    const n = keys.length;
    const dim = keys[0].length - 1;
    const slope = keys.map((_, i) => Array.from({ length: dim }, (_, d) => {
      const s = (j) => (keys[j + 1][d + 1] - keys[j][d + 1]) / (keys[j + 1][0] - keys[j][0]);
      if (n === 1) return 0;
      if (i === 0) return s(0);
      if (i === n - 1) return s(n - 2);
      const [a, b] = [s(i - 1), s(i)];
      if (a * b <= 0) return 0;
      const [ha, hb] = [keys[i][0] - keys[i - 1][0], keys[i + 1][0] - keys[i][0]];
      const [wa, wb] = [2 * hb + ha, hb + 2 * ha];
      return (wa + wb) / (wa / a + wb / b);
    }));
    const at = (t) => {
      let i = 0;
      while (i < n - 2 && t > keys[i + 1][0]) i++;
      if (n === 1) return keys[0].slice(1);
      const w = keys[i + 1][0] - keys[i][0];
      const k = (t - keys[i][0]) / w;
      return Array.from({ length: dim }, (_, d) => {
        const [p, q] = [keys[i][d + 1], keys[i + 1][d + 1]];
        const [a, b] = [slope[i][d], slope[i + 1][d]];
        if (k < 0) return p + a * (t - keys[i][0]);
        if (k > 1) return q + b * (t - keys[i + 1][0]);
        const [k2, k3] = [k * k, k * k * k];
        return (2 * k3 - 3 * k2 + 1) * p + (k3 - 2 * k2 + k) * w * a + (3 * k2 - 2 * k3) * q + (k3 - k2) * w * b;
      });
    };
    return dim === 1 ? (t) => at(t)[0] : (t) => v3(...at(t));
  };
  /** Slow drift of a hand held camera: the same every time, and never a jitter. */
  const sway = (t, seed = 0) => Math.sin(t * 0.021 + seed * 1.7) * 0.5 + Math.sin(t * 0.047 + seed * 4.1) * 0.32 + Math.sin(t * 0.113 + seed * 2.3) * 0.18;
  /** The knocks of a camera carried at a run. */
  const jolt = (t, seed = 0) => Math.sin(t * 0.31 + seed * 2.1) * 0.6 + Math.sin(t * 0.53 + seed * 5.3) * 0.4;

  // ---- Places ---------------------------------------------------------------

  const G = () => app.game;
  /** East, north and up at a place on the ground, with a way to walk about in it. */
  const field = (origin, ahead = null) => {
    const { place } = G();
    const p = place.planet;
    const up = origin.clone().normalize();
    const north = ahead ? ahead.clone() : v3().crossVectors(up, v3().crossVectors(Y, up));
    north.addScaledVector(up, -north.dot(up)).normalize();
    const east = v3().crossVectors(north, up).normalize();
    const f = {
      up, north, east,
      /** Metres to the right, ahead, and above the ground there. */
      at(x, z, y = 0) {
        const d = up.clone().multiplyScalar(p.radius).addScaledVector(east, x).addScaledVector(north, z).normalize();
        return d.multiplyScalar(p.radius + p.height({ x: d.x, y: d.y, z: d.z }) + y);
      },
      /** The same, above the level of the origin instead of above the ground. */
      air(x, z, y = 0) {
        return origin.clone().addScaledVector(east, x).addScaledVector(north, z).addScaledVector(up, y);
      },
      dir: (x, z, y = 0) => v3().addScaledVector(east, x).addScaledVector(north, z).addScaledVector(up, y).normalize(),
      /** Where something is, in these terms. */
      of(q) {
        const d = q.clone().sub(origin);
        return { x: d.dot(east), z: d.dot(north), y: d.dot(up) };
      },
    };
    return f;
  };
  /** Keeps a point `least` metres over the ground. */
  const clear = (p, least = 0.35) => {
    const { place } = G();
    if (!place.planet) return p;
    const low = least - place.altitude(p);
    return low > 0 ? p.addScaledVector(p.clone().normalize(), low) : p;
  };
  const look = (from, to, up = G().up, roll = 0) => {
    const q = new Q().setFromRotationMatrix(m.lookAt(from, to, up));
    return roll ? q.multiply(new Q().setFromAxisAngle(v3(0, 0, 1), roll)) : q;
  };
  /** The turn that looks along `ahead`, with `up` as near overhead as that allows. */
  const facing = (ahead, up) => look(v3(), ahead, up);
  const ofShip = (x, y, z) => {
    const { ship } = G();
    return v3(x, y, z).applyQuaternion(ship.quat).add(ship.pos);
  };

  // ---- Between two steps ----------------------------------------------------

  /** Everything the picture shows moving, as it is now. */
  const snap = () => {
    const { crew, ship, state, sys } = G();
    return {
      time: state.time, played: state.played, mode: crew.mode,
      crew: { pos: crew.pos.clone(), facing: crew.facing.clone(), yaw: crew.yaw, pitch: crew.pitch, stride: crew.stride, crouch: crew.crouch },
      ship: { pos: ship.pos.clone(), quat: ship.quat.clone(), gear: ship.gear, ramp: ship.ramp, burn: ship.burn },
      foes: new Map(sys.enemies.list.map((f) => [f, { pos: f.pos.clone(), quat: f.quat.clone(), up: f.up.clone(), stride: f.stride }])),
    };
  };
  const put = (a, b, k) => {
    const { crew, ship, state, sys } = G();
    state.time = lerp(a.time, b.time, k);
    state.played = lerp(a.played, b.played, k);
    ship.pos.lerpVectors(a.ship.pos, b.ship.pos, k);
    ship.quat.slerpQuaternions(a.ship.quat, b.ship.quat, k);
    for (const n of ["gear", "ramp", "burn"]) ship[n] = lerp(a.ship[n], b.ship[n], k);
    // Aboard counts from the ship and outside from the planet, so a step between the two is not slid along.
    const c = a.mode === b.mode ? a.crew : b.crew;
    crew.pos.lerpVectors(c.pos, b.crew.pos, k);
    crew.facing.lerpVectors(c.facing, b.crew.facing, k).normalize();
    crew.yaw = lerp(c.yaw, b.crew.yaw, k);
    crew.pitch = lerp(c.pitch, b.crew.pitch, k);
    crew.crouch = lerp(c.crouch, b.crew.crouch, k);
    crew.stride = lerp(a.crew.stride, b.crew.stride, k);
    for (const f of sys.enemies.list) {
      const y = b.foes.get(f);
      const x = a.foes.get(f) ?? y;
      if (!y) continue;
      f.pos.lerpVectors(x.pos, y.pos, k);
      f.quat.slerpQuaternions(x.quat, y.quat, k);
      f.up.lerpVectors(x.up, y.up, k).normalize();
      f.stride = lerp(x.stride, y.stride, k);
    }
    G().place.up(crew.outside ? crew.pos : ship.pos, G().up);
  };

  // ---- Stagecraft -----------------------------------------------------------

  // Loading the ground and shaking the camera read the wall clock. On the film's clock the ground always loads in full.
  let ticks = 0;
  performance.now = () => 1e6 + ticks * (1000 / 60);
  // Dust and sparks are thrown by chance. The same take throws them the same way.
  let seed = 1;
  const chance = Math.random;
  const luck = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /** Wraps what a view does, once for every career started. */
  const dress = () => {
    const { ship } = app.view;
    if (ship.dressed) return;
    ship.dressed = true;
    const { update } = ship;
    // The rooms are drawn only when the camera is near. Through an open ramp a long lens sees in from further off.
    ship.update = (dt, rig, map) => {
      update.call(ship, dt, rig, map);
      glaze(ship.exterior);
      trim(ship.flames.mat);
      ship.exterior.pane.visible = !rig.within;
      if (F.deep && !ship.interior.group.visible) {
        ship.interior.group.visible = true;
        ship.light(ship.interior);
      }
    };
    const { headlamp } = ship;
    // The lamp hangs on the eye of the player. When the pilot is seen from outside it belongs on the helmet.
    ship.headlamp = () => {
      headlamp.call(ship);
      const { crew, up, ship: s } = G();
      const { lamp } = stage;
      // Aboard, with the room lights on, it is switched off.
      if (crew.mode === "walk" && app.view.rig.free) lamp.intensity = 0;
      if (crew.mode !== "foot" || !app.view.rig.free) return;
      lamp.intensity = s.lamp ? F.lamp.power : 0;
      lamp.angle = F.lamp.angle;
      const side = v3().crossVectors(crew.facing, up);
      lamp.position.copy(crew.pos).addScaledVector(up, 1.78).addScaledVector(crew.facing, 0.24).addScaledVector(side, 0.14);
      lamp.target.position.copy(crew.pos).addScaledVector(up, 1.78 + F.lamp.tilt * 20).addScaledVector(crew.facing, 20);
      lamp.target.updateMatrixWorld();
    };
    let air = null;
    const disc = { value: { x: 60, y: 0.0125 } };
    stage.scene.traverse((o) => {
      const mat = o.material;
      if (!air && mat?.uniforms?.uAirM) air = mat.uniforms;
      if (!mat?.uniforms?.uTurn || mat.uniforms.uDisc) return;
      // The disc of the sun, strong enough to be seen through the air when a shot asks for it.
      mat.uniforms.uDisc = disc;
      mat.fragmentShader = mat.fragmentShader.replace("uniform vec3 uSun;", "uniform vec3 uSun; uniform vec2 uDisc;").replace("smoothstep(0.0125, 0.0112, ang)", "smoothstep(uDisc.y, uDisc.y * 0.92, ang)").replace("disc * 60.0", "disc * uDisc.x");
      mat.needsUpdate = true;
    });
    const { light } = stage;
    if (!stage.dressed) stage.light = (g, dt, focus, reach, inside, bolt) => {
      // The sun's shadows cover sixty metres round a walker. A wide shot needs more.
      light.call(stage, g, dt, F.focus ?? focus, F.reach ?? reach, inside, bolt);
      // The camera has a stop of its own, and a cleaner lens for shooting into the sun.
      stage.renderer.toneMappingExposure *= F.exposure;
      // Haze lights up round the sun until it hides the sun. A shot into it can have thinner haze.
      air.uAirM.value.copy(haze(air)).multiplyScalar(F.haze);
      [disc.value.x, disc.value.y] = F.disc;
      // Less light from the sky leaves whoever stands against the sun dark.
      stage.sky.intensity *= F.fill;
      stage.scene.environmentIntensity = F.fill;
      const { grade } = stage.post;
      grade.uniforms.uTint.value.set(...F.grade.tint);
      grade.uniforms.uSat.value = F.grade.sat;
      grade.uniforms.uHard.value = F.grade.hard;
      stage.post.bloom.strength = 0.4 * F.bloom;
      // A lit giant that fills an eighth of the sky lights the ground at night. The game has only the sun.
      if (F.moon) {
        const { sun } = stage;
        sun.position.copy(sun.target.position).addScaledVector(F.moon.dir, (F.reach ?? reach) * 4 + 200);
        sun.color.setRGB(1, 0.86, 0.68);
        sun.intensity = F.moon.power;
      }
    };
    stage.dressed = true;
    // One pixel of glint on a far off thing can be a thousand times white, and the bloom makes a lamp of it.
    const pass = stage.post.bloom.materialHighPassFilter;
    pass.fragmentShader = pass.fragmentShader.replace(/(vec4 texel = [^;]*;)/, "$1 texel.rgb = min(max(texel.rgb, vec3(0.0)), vec3(14.0));");
    pass.needsUpdate = true;
    // The colour of the hour, laid over the finished picture.
    const { material } = stage.post.grade;
    Object.assign(stage.post.grade.uniforms, { uTint: { value: v3(1, 1, 1) }, uSat: { value: 1 }, uHard: { value: 0 } });
    material.fragmentShader = material.fragmentShader
      .replace("void main() {", "uniform vec3 uTint; uniform float uSat; uniform float uHard;\nvoid main() {")
      .replace("float edge =", `col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSat) * uTint;
      col = mix(col, clamp((col - 0.45) * 1.35 + 0.5, 0.0, 1.0), uHard);
      float edge =`);
    material.needsUpdate = true;

    // The pilot's own walk is kept. A head can be turned on top of it, and sitting down can take time.
    const { pilot, foes, things } = app.view;
    const walk = pilot.update;
    pilot.update = (dt, rig) => {
      walk.call(pilot, dt, rig);
      const { group, rig: body } = pilot;
      const helmet = body.head.children[0];
      if (!helmet.visor) face(helmet);
      helmet.visor();
      dim(helmet.geometry, F.helmet);
      if (F.hidden) group.visible = false;
      if (F.sitting !== null) {
        const k = F.sitting;
        pilot.seated = k;
        pilot.gait *= 1 - k;
        pilot.pose(0);
        body.pack.visible = k < 0.05;
      }
      if (F.head) {
        body.head.rotation.y += F.head.yaw ?? 0;
        body.head.rotation.x += F.head.pitch ?? 0;
        body.torso.rotation.y += (F.head.yaw ?? 0) * 0.3;
      }
      // The game sets every angle again for each picture, but not the height of the chest.
      const chest = body.torso.position;
      chest.rest ??= chest.y;
      chest.y = chest.rest;
      if (F.breath) {
        const b = Math.sin(F.breath.at);
        chest.y += 0.007 * b;
        body.torso.rotation.x -= 0.022 * b;
        body.arms.forEach(({ shoulder, elbow }, i) => {
          shoulder.rotation.z += (i ? 1 : -1) * 0.035 * (b + 1);
          elbow.rotation.x += 0.05 * (b + 1);
        });
      }
      // Left hand on the throttle, right hand on the stick.
      if (F.hands) body.arms.forEach(({ shoulder, elbow }, i) => {
        const [x, z, e] = F.hands[i];
        shoulder.rotation.x += x;
        shoulder.rotation.z += z;
        elbow.rotation.x += e;
      });
    };
    const tool = things.update;
    things.update = (...a) => {
      tool.apply(things, a);
      if (!F.tool) things.tool.visible = false;
    };
    // The machines are the game's. A sleeping one folds its legs under it and its lamps are out.
    const stand = foes.update;
    foes.update = (dt) => {
      stand.call(foes, dt);
      for (const [f, { rig }] of foes.bodies) {
        if (!f.cast) continue;
        const mesh = rig.head ? rig.head.children[0] : rig.group.children[0];
        mesh.lit ??= bright(mesh.geometry);
        mesh.dark ??= dark(mesh.lit);
        mesh.geometry = f.eyes ? mesh.lit : mesh.dark;
        const k = f.fold;
        rig.group.position.addScaledVector(f.up, -0.8 * k);
        for (const l of rig.legs) {
          l.hip.rotation.x = lerp(l.hip.rotation.x, -1.9, k);
          l.knee.rotation.x = lerp(l.knee.rotation.x, 2.54, k);
        }
      }
    };
  };
  /** The far rim of a drive plume takes a power of a number just below nothing, which leaves a ring of dead pixels. */
  const trim = (mat) => {
    if (mat.trimmed) return;
    mat.trimmed = true;
    mat.fragmentShader = mat.fragmentShader.replaceAll("pow(1.0 - vZ,", "pow(max(1.0 - vZ, 0.0),").replaceAll("(1.0 - vZ);", "max(1.0 - vZ, 0.0);");
    mat.needsUpdate = true;
  };
  /**
   * The helmet is three balls, one through another, and the line where they meet is ragged from close by. This takes the two
   * inner ones out, and fits a gold visor with a round seal in their place. The lamps of the machines show in the gold.
   */
  const face = (mesh) => {
    const g = mesh.geometry;
    const { position, pbr, color } = g.attributes;
    const [A, G3, Mesh] = [position.constructor, Object.getPrototypeOf(g).constructor, Object.getPrototypeOf(mesh).constructor];
    const inner = (i) => Math.hypot(position.getX(i), position.getY(i) - 0.125, position.getZ(i) + 0.033) < 0.168 && ((pbr.getX(i) < 0.2 && pbr.getZ(i) === 0) || (Math.abs(pbr.getX(i) - 0.6) < 0.01 && Math.abs(position.getX(i)) < 0.1549 && Math.abs(pbr.getY(i) - 0.6) < 0.01 && color.getX(i) < 0.05));
    const c = v3();
    for (let i = 0; i < position.count; i += 3) if (inner(i) && inner(i + 1) && inner(i + 2)) for (let j = i; j < i + 3; j++) position.setXYZ(j, 0, 0.13, 0);
    position.needsUpdate = true;
    // A place on the helmet, by turn and height, `out` times as far from its middle.
    const at = (a, r, out) => {
      const k = r / (Math.abs(Math.cos(a)) ** 2.7 + Math.abs(Math.sin(a)) ** 2.7) ** (1 / 2.7);
      const [az, el] = [1.12 * k * Math.cos(a), -0.06 + 0.56 * k * Math.sin(a)];
      return v3(Math.sin(az) * Math.cos(el) * 0.17 * out, 0.13 + Math.sin(el) * 0.18 * out, 0.015 - Math.cos(az) * Math.cos(el) * 0.1785 * out);
    };
    const make = (rows, cols, point, tint, finish) => {
      const [pos, nor] = [[], []];
      const normal = (u, w) => {
        const e = 1e-3;
        const n = point(u + e, w).sub(point(u - e, w)).cross(point(u, w + e).sub(point(u, w - e))).normalize();
        return n;
      };
      const add = (u, w) => {
        pos.push(...point(u, w).toArray());
        nor.push(...normal(u, w).toArray());
      };
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const [u0, u1, w0, w1] = [i / cols, (i + 1) / cols, j / rows, (j + 1) / rows];
        for (const [u, w] of [[u0, w0], [u1, w0], [u1, w1], [u0, w0], [u1, w1], [u0, w1]]) add(u, w);
      }
      const n = pos.length / 3;
      const out = new G3();
      out.setAttribute("position", new A(new Float32Array(pos), 3));
      out.setAttribute("normal", new A(new Float32Array(nor), 3));
      out.setAttribute("color", new A(new Float32Array(Array.from({ length: n }, () => tint).flat()), 3));
      out.setAttribute("pbr", new A(new Float32Array(Array.from({ length: n }, () => finish).flat()), 3));
      return out;
    };
    const TURN = Math.PI * 2;
    const gold = make(18, 96, (u, w) => at(u * TURN, 0.02 + w * 0.98, 1.006 + 0.05 * (1 - (0.02 + w * 0.98) ** 2)), [0.62, 0.3, 0.075], [0.1, 0.92, 0]);
    const seal = make(12, 128, (u, w) => {
      const p = at(u * TURN, 1, 1.004);
      const along = at(u * TURN + 0.01, 1, 1.004).sub(at(u * TURN - 0.01, 1, 1.004)).normalize();
      const off = p.clone().sub(c.set(0, 0.13, 0.015)).normalize();
      const side = along.clone().cross(off).normalize();
      return p.addScaledVector(off, Math.sin(w * TURN) * 0.0085).addScaledVector(side, Math.cos(w * TURN) * 0.0115);
    }, [0.022, 0.024, 0.028], [0.5, 0.3, 0]);
    const eyes = { value: Array.from({ length: 8 }, () => v3(0, 0, 0)) };
    const on = { value: 0 };
    const mirror = (was) => {
      const skin = was.clone();
      skin.side = 2;
      skin.onBeforeCompile = (s, r) => {
        was.onBeforeCompile.call(was, s, r);
        Object.assign(s.uniforms, { uBump: { value: 0 }, uEyes: eyes, uEyesOn: on });
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform vec3 uEyes[8]; uniform float uEyesOn;")
          .replace("totalEmissiveRadiance +=", `if (vPbr.y > 0.8) for (int i = 0; i < 8; i++) {
            vec3 back = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
            float a = acos(clamp(dot(back, normalize(uEyes[i] - vWPos)), -1.0, 1.0));
            totalEmissiveRadiance += uEyesOn * vec3(1.0, 0.05, 0.025) * (7.0 * smoothstep(0.05, 0.032, a) + 0.5 * exp(-a * 9.0));
          }
          totalEmissiveRadiance +=`);
      };
      skin.customProgramCacheKey = () => `${was.customProgramCacheKey()}-visor`;
      return skin;
    };
    const skins = { in: mirror(stage.lib.suit), out: mirror(stage.lib.prop) };
    const parts = [gold, seal].map((k) => {
      const m = new Mesh(k, skins.out);
      m.receiveShadow = true;
      mesh.parent.add(m);
      return m;
    });
    mesh.visor = () => {
      for (const m of parts) m.material = mesh.material === stage.lib.suit ? skins.in : skins.out;
      const lit = (F.pack ?? []).filter((f) => f.eyes && app.view.foes.bodies.get(f)).slice(0, 4);
      on.value = F.mirror;
      for (let i = 0; i < 8; i++) {
        const f = lit[i >> 1];
        if (!f) {
          eyes.value[i].set(0, 1e6, 0);
          continue;
        }
        const { group } = app.view.foes.bodies.get(f).rig;
        group.updateWorldMatrix(true, false);
        // Set wider than they are, or a pair would be one spot in a mirror this round.
        eyes.value[i].set(i & 1 ? 0.62 : -0.62, 1.5, -1).applyMatrix4(group.matrixWorld);
      }
    };
  };
  /** The haze of this world as the game has it. */
  const haze = (air) => {
    const { planet, biome } = G().place;
    if (!planet || !biome) return air.uAirM.value.set(0, 0, 0);
    if (haze.of !== planet) {
      haze.of = planet;
      haze.is = air.uAirM.value.clone();
    }
    return haze.is;
  };
  /** Turns the two white lamps on a helmet down. At full they hide the face from a camera in front. */
  const dim = (g, k) => {
    const { pbr } = g.attributes;
    g.lamps ??= Array.from({ length: pbr.count }, (_, i) => i).filter((i) => pbr.getZ(i) > 10);
    if (g.at === k) return;
    g.at = k;
    for (const i of g.lamps) pbr.setZ(i, 14 * k);
    pbr.needsUpdate = true;
  };
  /** A walker's lamps are modelled inside its body, where nobody can see them. This brings them out, and makes them larger. */
  const bright = (g) => {
    const d = g.clone();
    const { pbr, position } = d.attributes;
    for (let i = 0; i < pbr.count; i++) if (pbr.getZ(i) > 4) {
      const c = Math.sign(position.getX(i)) * 0.15;
      position.setXYZ(i, c + (position.getX(i) - c) * 1.25, 1.5 + (position.getY(i) - 1.52) * 1.25, position.getZ(i) - 0.11);
      pbr.setZ(i, 7);
    }
    return d;
  };
  /**
   * The Dart's canopy is one opaque skin with the hull. This cuts it out, with the piece of hull below it, and puts clear
   * glass there, so that the pilot can be seen from outside.
   */
  const glaze = (exterior) => {
    const { shell, group } = exterior;
    if (shell.glazed) return;
    shell.glazed = true;
    const at = "varying vec3 vCut;\n";
    const inside = `bool canopy(vec3 p, float m) {
      if (p.z < -8.34 || p.z > -4.42) return false;
      bool a = p.z < -6.6;
      float k = a ? (p.z + 8.3) / 1.7 : (p.z + 6.6) / 2.2;
      vec4 q = a ? mix(vec4(0.7, 1.12, 0.62, 1.24), vec4(1.44, 1.02, 0.98, 2.28), k) : mix(vec4(1.44, 1.02, 0.98, 2.28), vec4(1.62, 1.1, 1.08, 2.42), k);
      return p.y > q.y - 0.01 && p.y < q.w + m && abs(p.x) < mix(q.x, q.z, clamp((p.y - q.y) / (q.w - q.y), 0.0, 1.0)) + m;
    }\n`;
    const cut = (s, test) => {
      s.vertexShader = at + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvCut = position;");
      s.fragmentShader = at + inside + s.fragmentShader.replace(/void main\(\)\s*\{/, (x) => `${x}\n${test}`);
    };
    const was = shell.material;
    const skin = was.clone();
    // The ribs are the only grey things there, and stay.
    skin.onBeforeCompile = (s, r) => {
      was.onBeforeCompile.call(was, s, r);
      cut(s, "if (canopy(vCut, 0.03) && !(vColor.b >= vColor.r && vColor.r < 0.06)) discard;");
    };
    skin.customProgramCacheKey = () => "glazed";
    shell.material = skin;
    const rows = [[-8.3, 0.7, 1.12, 0.62, 1.24], [-6.6, 1.44, 1.02, 0.98, 2.28], [-4.4, 1.62, 1.1, 1.08, 2.42]].map(([z, a, b, c, d]) => [v3(-a, b, z), v3(-c, d, z), v3(c, d, z), v3(a, b, z)]);
    const pts = [];
    const quad = (a, b, c, d) => pts.push(a, b, c, a, c, d);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) quad(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]);
    quad(rows[0][0], rows[0][3], rows[0][2], rows[0][1]);
    const g = new (Object.getPrototypeOf(shell.geometry).constructor)();
    const A = shell.geometry.attributes.position.constructor;
    g.setAttribute("position", new A(new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z])), 3));
    g.computeVertexNormals();
    const pane = new (Object.getPrototypeOf(shell).constructor)(g, stage.lib.glass.clone());
    Object.assign(pane.material, { opacity: 0.16, roughness: 0.03, side: 2, envMapIntensity: 1.6 });
    pane.renderOrder = 6;
    group.add(pane);
    exterior.pane = pane;
  };
  /** The same shape with its lamps out. */
  const dark = (g) => {
    const d = g.clone();
    const { pbr, color } = d.attributes;
    for (let i = 0; i < pbr.count; i++) if (pbr.getZ(i) > 0) {
      pbr.setXYZ(i, 0.4, 0.3, 0);
      color.setXYZ(i, 0.02, 0.01, 0.01);
    }
    return d;
  };

  const F = {
    V, Q, M, stage, v3, clamp, lerp, smooth, smoother, ramp, curve, sway, jolt, field, clear, look, facing, ofShip,
    get g() {
      return app.game;
    },
    deep: false,
    lamp: { power: 260, angle: 0.5, tilt: -0.12 },
    tool: false,
    hidden: false,
    sitting: null,
    head: null,
    reach: null,
    focus: null,
    exposure: 1,
    bloom: 1,
    /** How bright the lamps on the helmet look, of what the game gives them. */
    helmet: 0.25,
    haze: 1,
    fill: 1,
    disc: [60, 0.0125],
    grade: { tint: [1, 1, 1], sat: 1, hard: 0 },
    breath: null,
    hands: null,
    /** A small light of the film's own, that stays where it is put. */
    rim(n, pos, color, power, reach) {
      const k = stage.sparks[n];
      k.light.position.copy(pos);
      k.light.color.set(color);
      k.light.distance = reach;
      k.power = power;
      k.fade = 0;
    },
    /** How bright the lamps of the machines are in the visor. */
    mirror: 0,
    moon: null,
    /** Puts one of the game's machines in the shot, asleep. Its brain is left out: the shot says where it goes. */
    foe(kind, pos, towards) {
      const { sys, place } = G();
      const f = sys.enemies.spawn(kind, pos, null, false);
      f.def = { ...f.def, sight: 0, range: 0 };
      Object.assign(f, { cast: true, eyes: false, fold: 1 });
      place.up(pos, f.up);
      F.turnFoe(f, towards);
      return f;
    },
    turnFoe(f, towards, k = 1) {
      const d = towards.clone().sub(f.pos);
      d.addScaledVector(f.up, -d.dot(f.up));
      if (d.lengthSq() < 0.01) return;
      f.quat.slerp(facing(d.normalize(), f.up), k);
    },
    /** Walks a machine to a place on the ground, with its legs keeping time. */
    moveFoe(f, to) {
      const p = G().place.planet;
      const d = to.clone().normalize();
      const at = d.clone().multiplyScalar(p.radius + p.height({ x: d.x, y: d.y, z: d.z }));
      const far = at.distanceTo(f.pos);
      f.stride += far;
      f.vel.copy(at).sub(f.pos).multiplyScalar(60);
      f.pos.copy(at);
      f.up.copy(d);
    },
    /** Every sound the game asked for in this shot, with the frame. */
    heard: [],
    marks: {},
    now: 0,
    mark(name, frame = F.now) {
      F.marks[name] = frame;
    },
    /** A new career, in space over a world, in the ship it starts with. */
    career(body) {
      Math.random = chance;
      app.begin(1977);
      app.close();
      const { state, controls } = G();
      controls.release();
      state.docked = false;
      h.travel(body);
      state.pilot.health = 100;
      app.view.rig.chase = false;
      app.view.rig.orbit = false;
      G().bus.on("sound", ({ name, gain = 1, pos }) => F.heard.push({ frame: F.now, name, gain, ...(pos ? { far: Math.round(stage.camera.position.distanceTo(pos)) } : {}) }));
      dress();
    },
    /** Holds keys for as long as the shot says so. */
    keys(...held) {
      const { controls } = G();
      for (const k of ["forward", "back", "left", "right", "boost", "up", "down"]) (held.includes(k) ? controls.press(k) : controls.lift(k));
    },
    /** Keeps everything well: nobody dies, and no notice, frost or red edge gets into the picture. */
    tend() {
      const { state, sys } = G();
      state.pilot.health = 100;
      state.ship.fuel = Math.max(state.ship.fuel, 5);
      sys.damage.sting = 0;
      sys.life.feel.cold = 0;
      sys.life.bolt = 1e3;
      sys.combat.bolts.length = 0;
      const { list } = sys.enemies;
      for (let k = list.length - 1; k >= 0; k--) if (!list[k].cast) list.splice(k, 1);
    },
    /** One step of the game, and one frame of the film made of `subs` pictures. */
    frame(shot, i, subs = 1, draw = true) {
      const { game, view } = app;
      F.now = i;
      ticks++;
      const a = snap();
      shot.step?.(i);
      game.update(1 / 60);
      F.tend();
      shot.after?.(i);
      const b = snap();
      if (draw) glass.open();
      for (let k = 0; k < subs; k++) {
        const t = (k + 0.5) / subs;
        put(a, b, t);
        if (shot.sun) stage.envAge = k ? 0 : 1e9;
        const c = shot.cam(i + t);
        view.rig.free = { pos: c.pos, quat: c.quat ?? look(c.pos, c.look, c.up, c.roll ?? 0), fov: c.fov ?? 40, inside: c.inside ?? false };
        stage.idle = !draw;
        shot.pose?.(i + t);
        view.frame(1 / 60 / subs, 1, shot.fade?.(i + t) ?? 0);
        if (draw) glass.expose(subs);
      }
      stage.idle = false;
      put(b, b, 1);
      if (shot.pass && i >= 0) {
        const far = stage.camera.position.distanceTo(G().ship.pos);
        if (far < F.nearest) F.mark("ship-pass", i);
        F.nearest = Math.min(F.nearest, far);
      }
    },
    /** Gets everything ready for the first frame: `lead` frames of play unseen, then the ground, then the eye used to the light. */
    ready(shot) {
      seed = 77;
      Math.random = luck;
      F.heard.length = 0;
      F.marks = {};
      F.deep = shot.deep ?? true;
      Object.assign(F, { exposure: shot.exposure ?? 1, bloom: shot.bloom ?? 1, helmet: shot.helmet ?? 0.25, mirror: shot.mirror ?? 0, haze: shot.haze ?? 1, fill: shot.fill ?? 1, disc: shot.disc ?? [60, 0.0125], breath: null, hands: null, grade: { tint: [1, 1, 1], sat: 1, hard: 0 }, moon: null, tool: false, hidden: false, sitting: null, head: null, reach: shot.reach ?? null, focus: null });
      G().sys.enemies.enter();
      G().controls.release();
      app.view.effects.particles.clear?.();
      app.view.effects.flash = 0;
      app.view.effects.strikes.length = 0;
      for (const p of stage.sparks) p.power = 0;
      F.nearest = 1e9;
      F.lamp = { power: 260, angle: 0.5, tilt: -0.12, ...shot.lamp };
      shot.set?.();
      const lead = shot.lead ?? 30;
      const still = (i) => {
        const c = shot.cam(i);
        app.view.rig.free = { pos: c.pos, quat: c.quat ?? look(c.pos, c.look, c.up, c.roll ?? 0), fov: c.fov ?? 40, inside: c.inside ?? false };
        app.view.frame(1 / 30, 1, 0);
      };
      stage.idle = true;
      for (let i = 0; i < 400 && !(app.view.settled && app.view.ready); i++) still(-lead);
      stage.idle = false;
      for (let i = -lead; i < 0; i++) F.frame(shot, i, 1, false);
      stage.exposure = (() => {
        // What the eye would have settled at.
        stage.idle = true;
        const keep = stage.exposure;
        void keep;
        const wasPlayed = G().state.played;
        for (let i = 0; i < 40; i++) stage.light(G(), 0.2, G().crew.outside ? G().crew.pos : G().ship.pos, 60, app.view.rig.within, 0);
        G().state.played = wasPlayed;
        stage.idle = false;
        return stage.exposure;
      })();
      F.heard = F.heard.filter((s) => s.frame >= 0);
    },
  };

  // ---- The film itself ------------------------------------------------------

  /** Adds pictures together in linear light, and hands back the sum. */
  const glass = (() => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
    gl.getExtension("EXT_color_buffer_float");
    gl.getExtension("OES_texture_float_linear");
    const program = (frag) => {
      const p = gl.createProgram();
      const add = (type, text) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${text}`);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      };
      add(gl.VERTEX_SHADER, "out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }");
      add(gl.FRAGMENT_SHADER, frag);
      gl.linkProgram(p);
      return p;
    };
    const put = program("in vec2 uv; uniform sampler2D t; uniform float w; out vec4 o; void main() { o = vec4(pow(texture(t, uv).rgb, vec3(2.2)) * w, w); }");
    // A little grain at the end, which also hides the steps in a dark sky.
    const get = program("in vec2 uv; uniform sampler2D t; uniform float s; out vec4 o; float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } void main() { vec3 c = pow(texture(t, uv).rgb, vec3(1.0 / 2.2)); float n = h(gl_FragCoord.xy + s * 17.31) + h(gl_FragCoord.xy + s * 7.77 + 91.7) - 1.0; o = vec4(c + n * 0.0075 * smoothstep(0.0, 0.03, max(c.r, max(c.g, c.b))), 1.0); }");
    const [picture, sum] = [gl.createTexture(), gl.createTexture()];
    const target = gl.createFramebuffer();
    const buffer = { w: 0, h: 0, data: null };
    for (const t of [picture, sum]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    let grain = 0;
    return {
      size(w, hh) {
        [canvas.width, canvas.height, buffer.w, buffer.h] = [w, hh, w, hh];
        buffer.data = new Uint8Array(w * hh * 4);
        gl.bindTexture(gl.TEXTURE_2D, sum);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, hh, 0, gl.RGBA, gl.FLOAT, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0);
        gl.getExtension("EXT_float_blend");
      },
      open() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, buffer.w, buffer.h);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },
      expose(n) {
        gl.bindTexture(gl.TEXTURE_2D, picture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, stage.renderer.domElement);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(put);
        gl.uniform1f(gl.getUniformLocation(put, "w"), 1 / n);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
      },
      develop() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, sum);
        gl.useProgram(get);
        gl.uniform1f(gl.getUniformLocation(get, "s"), grain++ % 97);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, buffer.w, buffer.h, gl.RGBA, gl.UNSIGNED_BYTE, buffer.data);
        return buffer.data;
      },
    };
  })();
  F.glass = glass;
  F.shots = {};
  /** Films a stretch of a shot and posts every frame, or every `every`th, to whoever is keeping them. */
  F.roll = async (id, url, { from = 0, to, subs, every = 1, only = null }) => {
    const shot = F.shots[id];
    for (let i = from; i < to; i++) {
      const keep = only === null ? i % every === 0 || i === shot.frames - 1 : i === only;
      F.frame(shot, i, keep ? subs : 1, keep);
      if (!keep) continue;
      const r = await fetch(url, { method: "POST", body: glass.develop() });
      if (!r.ok) throw new Error(await r.text());
    }
  };
  window.F = F;
})();
