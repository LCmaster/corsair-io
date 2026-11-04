import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type StrataPieceKind = 'side' | 'cornerOuter' | 'cornerInner' | 'ramp' | 'top' | 'endCap';

export interface StrataPiece {
	name: string;
	kind: StrataPieceKind;
	/**
	 * Local positions transformed into kit-local coordinates:
	 * x: along span [-8.0, +8.0]
	 * y: outward depth (negative is outward cliff face, positive is inward plateau)
	 * z: vertical elevation [0.0, 10.0]
	 */
	positions: Float32Array;
	colors: Float32Array;
	normals: Float32Array;
	indices: Uint32Array;
	groups: { start: number; count: number; materialIndex: 0 | 1 }[];
	vertexCount: number;
	triangleCount: number;
}

export interface StrataKit {
	pieces: Map<string, StrataPiece>;
	spanLength: number; // 16.0m
	tierHeight: number; // 10.0m
	innerRadius: number; // 3.4m
	toeRadius: number; // -3.6m
}

export const STRATA_CONSTANTS = {
	SPAN_LENGTH: 16.0,
	TIER_HEIGHT: 10.0,
	INNER_S: 3.4,
	TOE_S: -3.6
} as const;

export function classifyPieceKind(name: string): StrataPieceKind {
	if (name.includes('Corner_Outer') || name.includes('Curve_Outer')) return 'cornerOuter';
	if (name.includes('Corner_Inner') || name.includes('Curve_Inner')) return 'cornerInner';
	if (name.includes('Side_Ramp') || name.includes('Transition_') || name.includes('Slope')) return 'ramp';
	if (name.includes('Connector_') || name.includes('EndCap')) return 'endCap';
	if (name.includes('Side_') || name.includes('Cliff_')) return 'side';
	if (name.includes('Top_')) return 'top';
	return 'side';
}

/**
 * Parses and extracts kit-normalized geometry from a loaded GLTF scene.
 */
export function extractStrataKitFromGLTF(gltfScene: THREE.Group): StrataKit {
	const pieces = new Map<string, StrataPiece>();

	gltfScene.traverse((child) => {
		if (!(child instanceof THREE.Mesh) || !child.geometry) return;

		// The mesh name or its immediate parent name
		let name = child.name;
		const isStrataOrGeo = (n: string) => n.startsWith('Strata_') || n.startsWith('GEO_');
		if (!name || !isStrataOrGeo(name)) {
			if (child.parent && isStrataOrGeo(child.parent.name)) {
				name = child.parent.name;
			}
		}
		if (!name || !isStrataOrGeo(name)) return;

		// If a mesh has multi-primitive parts with identical base name (e.g. grass and rock),
		// merge or aggregate them. Let's inspect the geometry attributes.
		const geo = child.geometry;
		const posAttr = geo.getAttribute('position');
		if (!posAttr) return;

		const normAttr = geo.getAttribute('normal');
		const colAttr = geo.getAttribute('color') || geo.getAttribute('_color_0');

		const matName = Array.isArray(child.material)
			? child.material[0]?.name
			: child.material?.name;
		const isGrass =
			matName === 'M_Stylized_Grass' ||
			(!matName && (name.includes('Top_Grassy') || name.includes('Grass')));
		const primitiveMaterialIndex: 0 | 1 = isGrass ? 1 : 0;

		const vertexCount = posAttr.count;
		const positions = new Float32Array(vertexCount * 3);
		const normals = new Float32Array(vertexCount * 3);
		const colors = new Float32Array(vertexCount * 3);

		// GLTF is Y-up: [x_g, y_g, z_g].
		// In our blender scene, Z is up, X is along span, Y is depth.
		// Blender's Y-up glTF exporter maps:
		// x_g = x_blender
		// y_g = z_blender
		// z_g = -y_blender
		// Therefore:
		// x_kit = x_g
		// y_kit = -z_g
		// z_kit = y_g
		for (let i = 0; i < vertexCount; i++) {
			const xg = posAttr.getX(i);
			const yg = posAttr.getY(i);
			const zg = posAttr.getZ(i);

			positions[i * 3 + 0] = xg;
			positions[i * 3 + 1] = -zg;
			positions[i * 3 + 2] = yg;

			if (normAttr) {
				const nxg = normAttr.getX(i);
				const nyg = normAttr.getY(i);
				const nzg = normAttr.getZ(i);
				normals[i * 3 + 0] = nxg;
				normals[i * 3 + 1] = -nzg;
				normals[i * 3 + 2] = nyg;
			}

			// Assign stylized Caribbean vertex colors matching the island palette:
			// Grass: lush coastal lawn [0.35, 0.65, 0.28] matching plateau-skirt.ts
			// Rock: warm limestone [0.72, 0.68, 0.62] with subtle stratification
			if (primitiveMaterialIndex === 1) {
				const upDot = normAttr ? Math.max(0.0, normAttr.getY(i)) : 1.0;
				colors[i * 3 + 0] = 0.33 + upDot * 0.04;
				colors[i * 3 + 1] = 0.64 + upDot * 0.04;
				colors[i * 3 + 2] = 0.26 + upDot * 0.04;
			} else {
				const band = Math.sin(yg * 1.5) * 0.03;
				colors[i * 3 + 0] = 0.72 + band;
				colors[i * 3 + 1] = 0.68 + band;
				colors[i * 3 + 2] = 0.62 + band;
			}
		}

		let indices: Uint32Array;
		if (geo.index) {
			indices = new Uint32Array(geo.index.array);
		} else {
			indices = new Uint32Array(vertexCount);
			for (let i = 0; i < vertexCount; i++) indices[i] = i;
		}

		// Material groups
		const groups: { start: number; count: number; materialIndex: 0 | 1 }[] = [];
		if (geo.groups && geo.groups.length > 0) {
			for (const g of geo.groups) {
				groups.push({
					start: g.start,
					count: g.count,
					materialIndex: (g.materialIndex ?? 0) === 1 ? 1 : 0
				});
			}
		} else {
			// Single group from authoritative glTF primitive material
			groups.push({
				start: 0,
				count: indices.length,
				materialIndex: primitiveMaterialIndex
			});
		}

		// Clean glTF duplicate suffixes like .001 or _1 / _2 from multi-material primitives
		// e.g. Strata_Corner_Outer_Grassy_01_1 -> Strata_Corner_Outer_Grassy_01
		// e.g. GEO_Cliff_01_Classic_1 -> GEO_Cliff_01_Classic
		// e.g. GEO_Curve_Outer_15Deg_2 -> GEO_Curve_Outer_15Deg
		let finalName = name.replace(/_primitive\d+$/, '').replace(/_([1-9])$/, '');
		finalName = finalName.replace(/\.\d+$/, '');
		const kind = classifyPieceKind(finalName);

		// If this piece already exists (due to multi-primitive split in glTF), append or merge
		if (pieces.has(finalName)) {
			const existing = pieces.get(finalName)!;
			const mergedPos = new Float32Array(existing.positions.length + positions.length);
			mergedPos.set(existing.positions, 0);
			mergedPos.set(positions, existing.positions.length);

			const mergedNorm = new Float32Array(existing.normals.length + normals.length);
			mergedNorm.set(existing.normals, 0);
			mergedNorm.set(normals, existing.normals.length);

			const mergedCol = new Float32Array(existing.colors.length + colors.length);
			mergedCol.set(existing.colors, 0);
			mergedCol.set(colors, existing.colors.length);

			const offset = existing.vertexCount;
			const mergedIndices = new Uint32Array(existing.indices.length + indices.length);
			mergedIndices.set(existing.indices, 0);
			for (let i = 0; i < indices.length; i++) {
				mergedIndices[existing.indices.length + i] = indices[i] + offset;
			}

			const mergedGroups = [...existing.groups];
			const groupOffset = existing.indices.length;
			for (const g of groups) {
				mergedGroups.push({
					start: g.start + groupOffset,
					count: g.count,
					materialIndex: g.materialIndex
				});
			}

			pieces.set(finalName, {
				name: finalName,
				kind,
				positions: mergedPos,
				normals: mergedNorm,
				colors: mergedCol,
				indices: mergedIndices,
				groups: mergedGroups,
				vertexCount: existing.vertexCount + vertexCount,
				triangleCount: (existing.indices.length + indices.length) / 3
			});
		} else {
			pieces.set(finalName, {
				name: finalName,
				kind,
				positions,
				normals,
				colors,
				indices,
				groups,
				vertexCount,
				triangleCount: indices.length / 3
			});
		}
	});

	return {
		pieces,
		spanLength: STRATA_CONSTANTS.SPAN_LENGTH,
		tierHeight: STRATA_CONSTANTS.TIER_HEIGHT,
		innerRadius: STRATA_CONSTANTS.INNER_S,
		toeRadius: STRATA_CONSTANTS.TOE_S
	};
}

const cachedKitPromises = new Map<string, Promise<StrataKit>>();

/**
 * Loads the Stylized Strata Kit glTF asset asynchronously.
 */
export async function loadStrataKit(
	url = '/models/geological_pack_02_core.glb',
	loader?: GLTFLoader
): Promise<StrataKit> {
	let promise = cachedKitPromises.get(url);
	if (promise) return promise;

	promise = new Promise<StrataKit>((resolve, reject) => {
		const gltfLoader = loader ?? new GLTFLoader();
		gltfLoader.load(
			url,
			(gltf) => {
				try {
					const kit = extractStrataKitFromGLTF(gltf.scene);
					resolve(kit);
				} catch (err) {
					reject(err);
				}
			},
			undefined,
			(error) => reject(error)
		);
	});

	cachedKitPromises.set(url, promise);
	return promise;
}
