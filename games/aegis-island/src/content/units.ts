/** x, y, z in metres. Negative z is forward. */
export type Vec3 = readonly [x: number, y: number, z: number];
/** A low and a high value to pick between. */
export type Span = readonly [low: number, high: number];

export type Team = "resistance" | "aegis" | "corsair";
