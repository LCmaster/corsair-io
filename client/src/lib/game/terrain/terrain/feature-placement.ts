import type { CanonicalCoastline, Point2D, ShapeDescriptors } from '../core/types';
import type { SignedDistanceField } from '../shape/signed-distance';
import type { TerrainPrimitive } from './primitives/base-primitive';
import { PeakPrimitive } from './primitives/peak';
import { RidgePrimitive } from './primitives/ridge';
import { PlateauPrimitive } from './primitives/plateau';
import { ValleyPrimitive } from './primitives/valley';
import type { TerrainConfig } from './config/terrain-config';
import { deriveSeed, PRNG } from '../core/random';
import { isPointInPolygon } from '../shape/spatial-index';

export interface PlacedFeatures {
	primitives: TerrainPrimitive[];
	peaks: PeakPrimitive[];
	ridges: RidgePrimitive[];
	plateaus: PlateauPrimitive[];
	valleys: ValleyPrimitive[];
	maxInscribedDistance: number;
	anchorPoints: {
		peaks: Point2D[];
		plateaus: Point2D[];
		valleys: Point2D[];
	};
}

/**
 * Deterministically generates and places terrain primitives adapted to island geometry,
 * shape descriptors, and signed distance constraints.
 */
export function generateTerrainFeatures(
	coastline: CanonicalCoastline,
	descriptors: ShapeDescriptors,
	sdf: SignedDistanceField,
	config: TerrainConfig
): PlacedFeatures {
	const placementPrng = new PRNG(deriveSeed(config.islandSeed, 'feature_placement'));
	const paramPrng = new PRNG(deriveSeed(config.islandSeed, 'feature_params'));

	const bounds = descriptors.bounds;
	const area = descriptors.area;
	const orientation = descriptors.principalOrientation;
	const [cx, cz] = descriptors.centroid;

	const maxHeight = config.elevationRange[1];
	const minHeight = config.elevationRange[0];

	// 1. Find point of maximum interior clearance (deepest inland point)
	let maxInlandDist = 0;
	let deepInlandPt: Point2D = [cx, cz];

	// Grid probe over bounding box
	const probeStep = Math.max(15.0, Math.min(40.0, Math.min(bounds.width, bounds.height) / 10.0));
	for (let x = bounds.minX; x <= bounds.maxX; x += probeStep) {
		for (let z = bounds.minZ; z <= bounds.maxZ; z += probeStep) {
			const d = sdf.getSignedDistance(x, z);
			if (d > maxInlandDist) {
				maxInlandDist = d;
				deepInlandPt = [x, z];
			}
		}
	}

	// Scale factor based on island area relative to standard medium island (~70,000 m^2)
	const areaScale = Math.max(0.4, Math.min(1.8, Math.sqrt(area / 70000.0)));
	const isSmallIsland = maxInlandDist < 35.0 || area < 15000;
	const isElongated = bounds.width / Math.max(1.0, bounds.height) > 1.8 || bounds.height / Math.max(1.0, bounds.width) > 1.8;

	const peaks: PeakPrimitive[] = [];
	const ridges: RidgePrimitive[] = [];
	const plateaus: PlateauPrimitive[] = [];
	const valleys: ValleyPrimitive[] = [];

	const anchorPeaks: Point2D[] = [];
	const anchorPlateaus: Point2D[] = [];
	const anchorValleys: Point2D[] = [];

	const archetype = config.archetypeId;

	// -------------------------------------------------------------
	// 2. PRIMARY FORMATION: Peak or Central Mass
	// -------------------------------------------------------------
	const mainPeakDist = Math.max(10.0, maxInlandDist);
	const mainPeakRadius = Math.min(mainPeakDist * 1.8, Math.max(25.0, maxInlandDist * 1.4));

	if (archetype === 'VOLCANIC') {
		// Dominant volcanic summit at deepest inland point
		const vPeak = new PeakPrimitive({
			cx: deepInlandPt[0],
			cz: deepInlandPt[1],
			height: maxHeight * 0.95,
			radiusX: mainPeakRadius * 1.2,
			radiusZ: mainPeakRadius * 1.1,
			rotation: orientation,
			falloff: 'sharp',
			seed: paramPrng.nextInt(0, 100000)
		});
		peaks.push(vPeak);
		anchorPeaks.push(deepInlandPt);

		// Deep caldera basin depression offset near summit
		const calderaDist = mainPeakRadius * 0.25;
		const calderaAngle = paramPrng.next() * Math.PI * 2;
		const calX = deepInlandPt[0] + Math.cos(calderaAngle) * calderaDist;
		const calZ = deepInlandPt[1] + Math.sin(calderaAngle) * calderaDist;
		valleys.push(
			new ValleyPrimitive({
				cx: calX,
				cz: calZ,
				depth: maxHeight * 0.35,
				radiusX: mainPeakRadius * 0.35,
				radiusZ: mainPeakRadius * 0.35,
				falloff: 'gaussian'
			})
		);
		anchorValleys.push([calX, calZ]);

		// Radial ridges radiating from volcano center
		const ridgeCount = Math.floor(3 * config.ridgeDensity * (isSmallIsland ? 0.5 : 1.0));
		for (let r = 0; r < ridgeCount; r++) {
			const angle = (r / ridgeCount) * Math.PI * 2 + paramPrng.nextRange(-0.3, 0.3);
			const ridgeLen = mainPeakRadius * 1.2;
			const endX = deepInlandPt[0] + Math.cos(angle) * ridgeLen;
			const endZ = deepInlandPt[1] + Math.sin(angle) * ridgeLen;

			if (sdf.getSignedDistance(endX, endZ) > 8.0) {
				ridges.push(
					new RidgePrimitive({
						start: deepInlandPt,
						end: [endX, endZ],
						height: maxHeight * 0.45,
						width: 32.0 * areaScale,
						falloff: 'sharp',
						seed: paramPrng.nextInt(0, 100000)
					})
				);
			}
		}
	} else if (archetype === 'TROPICAL_HIGHLANDS') {
		// Prominent peak + broad surrounding plateaus
		const pHeight = maxHeight * 0.85;
		peaks.push(
			new PeakPrimitive({
				cx: deepInlandPt[0] + paramPrng.nextRange(-10, 10),
				cz: deepInlandPt[1] + paramPrng.nextRange(-10, 10),
				height: pHeight,
				radiusX: mainPeakRadius * 0.8,
				radiusZ: mainPeakRadius * 0.8,
				rotation: orientation,
				falloff: 'smooth',
				seed: paramPrng.nextInt(0, 100000)
			})
		);
		anchorPeaks.push(deepInlandPt);

		// Multiple broad plateaus
		const plateauCount = Math.floor(2 * config.plateauDensity * (isSmallIsland ? 0.5 : 1.0));
		for (let i = 0; i < plateauCount; i++) {
			const offsetAngle = orientation + (i * Math.PI) / 2 + paramPrng.nextRange(-0.4, 0.4);
			const offsetDist = mainPeakRadius * 0.65;
			const px = deepInlandPt[0] + Math.cos(offsetAngle) * offsetDist;
			const pz = deepInlandPt[1] + Math.sin(offsetAngle) * offsetDist;

			if (sdf.getSignedDistance(px, pz) > 15.0) {
				const platRadius = mainPeakRadius * 0.7;
				plateaus.push(
					new PlateauPrimitive({
						cx: px,
						cz: pz,
						height: maxHeight * 0.55,
						radiusX: platRadius,
						radiusZ: platRadius * 0.85,
						rotation: offsetAngle,
						flatnessRatio: 0.65,
						edgeTransition: 'smooth'
					})
				);
				anchorPlateaus.push([px, pz]);
			}
		}
	} else if (archetype === 'LOWLAND') {
		// Broad, low rolling hills and gentle valley basin
		const lowHeight = maxHeight * 0.75;
		const hillRadius = mainPeakRadius * 1.4;
		peaks.push(
			new PeakPrimitive({
				cx: deepInlandPt[0],
				cz: deepInlandPt[1],
				height: lowHeight,
				radiusX: hillRadius,
				radiusZ: hillRadius * 0.9,
				rotation: orientation,
				falloff: 'smoother',
				seed: paramPrng.nextInt(0, 100000)
			})
		);
		anchorPeaks.push(deepInlandPt);

		// Gentle interior valley
		const valDist = hillRadius * 0.5;
		const valAngle = orientation + Math.PI / 2;
		const vx = deepInlandPt[0] + Math.cos(valAngle) * valDist;
		const vz = deepInlandPt[1] + Math.sin(valAngle) * valDist;
		if (sdf.getSignedDistance(vx, vz) > 10.0) {
			valleys.push(
				new ValleyPrimitive({
					cx: vx,
					cz: vz,
					depth: lowHeight * 0.35,
					radiusX: hillRadius * 0.6,
					radiusZ: hillRadius * 0.6,
					falloff: 'smoother'
				})
			);
			anchorValleys.push([vx, vz]);
		}
	} else {
		// RUGGED: Multiple jagged summits connected by sharp ridges
		const peakCount = Math.floor(3 * config.peakDensity * (isSmallIsland ? 0.6 : 1.0));
		const summitPoints: Point2D[] = [];

		for (let p = 0; p < peakCount; p++) {
			let px = deepInlandPt[0];
			let pz = deepInlandPt[1];

			if (p > 0) {
				const angle = orientation + (p * Math.PI) / 2 + placementPrng.nextRange(-0.5, 0.5);
				const dist = mainPeakRadius * 0.75;
				px = deepInlandPt[0] + Math.cos(angle) * dist;
				pz = deepInlandPt[1] + Math.sin(angle) * dist;
			}

			if (sdf.getSignedDistance(px, pz) > 14.0) {
				const pHeight = maxHeight * (0.65 + 0.35 * paramPrng.next());
				const pRadius = mainPeakRadius * (0.45 + 0.3 * paramPrng.next());
				peaks.push(
					new PeakPrimitive({
						cx: px,
						cz: pz,
						height: pHeight,
						radiusX: pRadius,
						radiusZ: pRadius * 0.8,
						rotation: paramPrng.next() * Math.PI,
						falloff: 'sharp',
						seed: paramPrng.nextInt(0, 100000)
					})
				);
				summitPoints.push([px, pz]);
				anchorPeaks.push([px, pz]);
			}
		}

		// Connecting knife-edge ridges between summits
		for (let i = 0; i < summitPoints.length - 1; i++) {
			ridges.push(
				new RidgePrimitive({
					start: summitPoints[i],
					end: summitPoints[i + 1],
					height: maxHeight * 0.55,
					width: 24.0 * areaScale,
					falloff: 'sharp',
					seed: paramPrng.nextInt(0, 100000)
				})
			);
		}
	}

	// -------------------------------------------------------------
	// 3. ELONGATED ISLAND ADAPTATION: Spine along principal axis
	// -------------------------------------------------------------
	if (isElongated && ridges.length === 0 && !isSmallIsland) {
		const spineLen = Math.min(bounds.width, bounds.height) * 0.8;
		const dx = Math.cos(orientation) * spineLen * 0.5;
		const dz = Math.sin(orientation) * spineLen * 0.5;
		const p1: Point2D = [deepInlandPt[0] - dx, deepInlandPt[1] - dz];
		const p2: Point2D = [deepInlandPt[0] + dx, deepInlandPt[1] + dz];

		if (sdf.getSignedDistance(p1[0], p1[1]) > 10.0 && sdf.getSignedDistance(p2[0], p2[1]) > 10.0) {
			ridges.push(
				new RidgePrimitive({
					start: p1,
					end: p2,
					height: maxHeight * 0.5,
					width: 30.0 * areaScale,
					falloff: 'smooth',
					seed: paramPrng.nextInt(0, 100000)
				})
			);
		}
	}

	const primitives: TerrainPrimitive[] = [...peaks, ...ridges, ...plateaus, ...valleys];

	return {
		primitives,
		peaks,
		ridges,
		plateaus,
		valleys,
		maxInscribedDistance: maxInlandDist,
		anchorPoints: {
			peaks: anchorPeaks,
			plateaus: anchorPlateaus,
			valleys: anchorValleys
		}
	};
}
