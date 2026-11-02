export type Point2D = [number, number]; // [lx, lz] in local meters relative to island center

export type Segment2D = [Point2D, Point2D];

export type Polygon2D = Point2D[];

export interface Bounds2D {
	minX: number;
	minZ: number;
	maxX: number;
	maxZ: number;
	width: number;
	height: number;
}

export interface GenerationIdentity {
	islandId: number;
	seed: number;
	generatorVersion: number;
	profileId: string;
	profileVersion: number;
}

export interface IslandSeeds {
	terrain: number;
	geology: number;
	vegetation: number;
	shoreline: number;
	decoration: number;
}

export interface ShapeDescriptors {
	area: number;
	perimeter: number;
	centroid: Point2D;
	bounds: Bounds2D;
	principalOrientation: number;
	meanRadius: number;
	isStarConvex: boolean;
}

export interface CanonicalCoastline {
	originalPolygon: Polygon2D;
	resampledBoundary: Polygon2D;
	segmentLengths: Float32Array;
	cumulativeDistances: Float32Array;
	totalPerimeter: number;
}

export interface TriangulatedMesh2D {
	/**
	 * Flat 2D position buffer: [x0, z0, x1, z1, ...] in local meters
	 */
	positions: Float32Array;
	/**
	 * Triangle vertex index triplets: [i0, i1, i2, ...]
	 */
	indices: Uint32Array;
	vertexCount: number;
	triangleCount: number;
	/**
	 * Original boundary vertex count (indices 0..boundaryVertexCount-1 belong to coastline)
	 */
	boundaryVertexCount: number;
}

export interface TopologyValidationResult {
	isValid: boolean;
	degenerateCount: number;
	invertedCount: number;
	sliverCount: number;
	exteriorCount: number;
	meshArea: number;
	polygonArea: number;
	areaDifferenceRatio: number;
	errors: string[];
}
